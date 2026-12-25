import type {
  ExecutionContext,
  MessageBatch,
  ScheduledController,
} from "@cloudflare/workers-types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import { env as fakeBindings } from "../helpers/cloudflare-workers.js";

const { mockUseD1Binding, loadedModules, handlerFailure, settle, reportedTags, REQUEST_ID } =
  vi.hoisted(() => {
    const failure: { error: Error | null } = { error: null };

    function settle(): void {
      if (failure.error !== null) {
        throw failure.error;
      }
    }

    return {
      mockUseD1Binding: vi.fn(),
      loadedModules: new Set<string>(),
      handlerFailure: failure,
      settle,
      reportedTags: new Array<Record<string, string>>(),
      REQUEST_ID: "req_index_test",
    };
  });

vi.mock("@huglead/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@huglead/db")>()),
  useD1Binding: mockUseD1Binding,
}));

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/lib/error-reporting.js")>();

  return {
    ...actual,
    reportError: vi.fn(() => {
      reportedTags.push(actual.withErrorScope((scope) => scope.getTags()));
    }),
  };
});

vi.mock("../../src/app.js", async () => {
  loadedModules.add("app");
  const { setErrorTags } = await import("../../src/lib/error-reporting.js");

  return {
    app: {
      fetch: vi.fn(async () => {
        setErrorTags({ request_id: REQUEST_ID });
        settle();
        return new Response("ok");
      }),
    },
  };
});
vi.mock("../../src/cron.js", () => {
  loadedModules.add("cron");
  return { runCron: vi.fn(async () => settle()) };
});
vi.mock("../../src/engine/consumer.js", () => {
  loadedModules.add("consumer");
  return { consumeEngineBatch: vi.fn(async () => settle()) };
});
const worker = await import("../../src/index.js");
const { reportError } = await import("../../src/lib/error-reporting.js");
const loadedAtModuleLoad = [...loadedModules];

const handlers = worker.default;

const CTX = mockDeep<ExecutionContext>();
const CONTROLLER = mockDeep<ScheduledController>();
Object.defineProperty(CONTROLLER, "cron", { value: "*/5 * * * *" });
const BATCH = mockDeep<MessageBatch>();

describe("worker module load", () => {
  it("registers the D1 binding as the database for the shared Prisma client", () => {
    expect(mockUseD1Binding).toHaveBeenCalledExactlyOnceWith(fakeBindings.DB);
  });

  it("leaves the app, the cron and the job consumer to the first event that uses them", async () => {
    expect(loadedAtModuleLoad).toEqual([]);

    await handlers.fetch(new Request("https://api.test/api/health"), fakeBindings, CTX);
    await handlers.scheduled({ cron: "*/5 * * * *" } as ScheduledController);
    await handlers.queue(BATCH);

    expect([...loadedModules].sort()).toEqual(["app", "consumer", "cron"]);
  });
});

async function fetchRequest(): Promise<Response> {
  return handlers.fetch(new Request("https://api.test/api/organizations"), fakeBindings, CTX);
}

const WORKER_HANDLERS: ReadonlyArray<readonly [string, () => Promise<unknown>]> = [
  ["fetch", fetchRequest],
  ["scheduled", async () => handlers.scheduled(CONTROLLER)],
  ["queue", async () => handlers.queue(BATCH)],
];

describe("Worker handlers", () => {
  beforeEach(() => {
    reportedTags.length = 0;
    vi.mocked(reportError).mockClear();
  });

  afterEach(() => {
    handlerFailure.error = null;
  });

  it.each(WORKER_HANDLERS)(
    "%s reports an error that escapes it under its op and rethrows it",
    async (op, call) => {
      const failure = new Error(`${op} failed`);
      handlerFailure.error = failure;

      await expect(call()).rejects.toBe(failure);
      expect(reportError).toHaveBeenCalledExactlyOnceWith(failure, { extra: { op } });
    },
  );

  it.each(WORKER_HANDLERS)(
    "%s passes an event that succeeds through unreported",
    async (_op, call) => {
      await call();

      expect(reportError).not.toHaveBeenCalled();
    },
  );

  it("reports an error that escapes a request inside the request's own error scope, tagged with its request_id", async () => {
    handlerFailure.error = new Error("route failed");

    await expect(fetchRequest()).rejects.toThrow("route failed");
    expect(reportedTags).toEqual([{ request_id: REQUEST_ID }]);
  });
});

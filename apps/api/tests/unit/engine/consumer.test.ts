import { httpStatus } from "@huglead/shared/constants";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { JobHandlers } from "../../../src/engine/handlers.js";
import type { EngineMessage } from "../../../src/engine/messages.js";
import { captureConsoleLines, loggedLines, type LoggedLine } from "../../helpers/console-lines.js";
import { batchOf, delivery, outcomes } from "../../helpers/engine-batch.js";
import { allMessages, messageOfType } from "../../helpers/engine-messages.js";

interface ReportedScope {
  tags: Record<string, string>;
  userId: string | undefined;
}

const { access, reportedScopes } = vi.hoisted(() => ({
  access: { isRefused: false },
  reportedScopes: new Array<ReportedScope>(),
}));

vi.mock("../../../src/lib/error-reporting.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../src/lib/error-reporting.js")>();
  const recordScope = (): void => {
    reportedScopes.push(
      actual.withErrorScope((scope) => ({ tags: scope.getTags(), userId: scope.getUserId() })),
    );
  };

  return { ...actual, reportError: vi.fn(recordScope), reportMessage: vi.fn(recordScope) };
});

vi.mock("../../../src/engine/job-access.js", () => ({
  runWithAccess: async (_message: EngineMessage, work: () => Promise<void>) => {
    if (access.isRefused) {
      return false;
    }

    await work();
    return true;
  },
}));

const { consumeEngineBatch } = await import("../../../src/engine/consumer.js");
const { BudgetRefusedError } = await import("../../../src/engine/preview/unpaid-run.js");
const { VendorError } = await import("../../../src/engine/vendor-error.js");
const { reportError, reportMessage, withErrorScope } =
  await import("../../../src/lib/error-reporting.js");

function pollFailingWith(error: Error): JobHandlers {
  return {
    "query.poll": async () => async () => {
      throw error;
    },
  };
}

beforeEach(() => {
  access.isRefused = false;
  outcomes.clear();
  reportedScopes.length = 0;
  vi.mocked(reportError).mockClear();
  vi.mocked(reportMessage).mockClear();
});

describe("consumeEngineBatch", () => {
  it("runs each message through the handler of its type and acknowledges it", async () => {
    const handled: EngineMessage[] = [];
    const handle = async (message: EngineMessage): Promise<void> => {
      handled.push(message);
    };
    const load = async () => handle;

    await consumeEngineBatch(
      batchOf(...allMessages.map((message) => delivery(message.type, message))),
      {
        "profile.build": load,
        "customer.write": load,
        "searches.extend": load,
        "searches.replan": load,
        "events.plan": load,
        "accounts.sync": load,
        "query.poll": load,
        "query.collect": load,
        "signals.grade": load,
        "lead.enrich": load,
        "lead.draft": load,
        "rejection.changed": load,
        "targeting.apply": load,
        "digest.send": load,
      },
    );

    expect(handled).toEqual(allMessages);
    expect([...outcomes]).toEqual(allMessages.map(({ type }) => [type, "acknowledged"]));
    expect(reportError).not.toHaveBeenCalled();
    expect(reportMessage).not.toHaveBeenCalled();
  });

  it("reports and retries only the failing message of a batch, in that message's own scope", async () => {
    const failure = new Error("poll failed");
    const handlers: JobHandlers = {
      ...pollFailingWith(failure),
      "lead.draft": async () => async () => undefined,
    };

    await withErrorScope(async (scope) => {
      scope.setUser("user-1");
      await consumeEngineBatch(
        batchOf(
          delivery("first", messageOfType["lead.draft"]),
          delivery("failing", messageOfType["query.poll"]),
          delivery("last", messageOfType["lead.draft"]),
        ),
        handlers,
      );
    });

    expect(Object.fromEntries(outcomes)).toEqual({
      first: "acknowledged",
      failing: { retryAfterSeconds: 30 },
      last: "acknowledged",
    });
    expect(reportError).toHaveBeenCalledExactlyOnceWith(failure, {
      extra: { type: "query.poll", attempt: 1, queryId: "query-1" },
    });
    expect(reportedScopes).toEqual([{ tags: { job: "query.poll" }, userId: undefined }]);
  });

  it("retries a message whose handler could not be loaded", async () => {
    await consumeEngineBatch(batchOf(delivery("job", messageOfType["query.poll"])), {
      "query.poll": async () => {
        throw new Error("chunk failed to load");
      },
    });

    expect(outcomes.get("job")).toEqual({ retryAfterSeconds: 30 });
  });

  it("doubles the delay with each attempt, up to an hour", async () => {
    const attempts = [1, 2, 3, 20];

    await consumeEngineBatch(
      batchOf(
        ...attempts.map((attempt) =>
          delivery(`attempt-${String(attempt)}`, messageOfType["query.poll"], attempt),
        ),
      ),
      pollFailingWith(new Error("poll failed")),
    );

    expect([...outcomes.values()]).toEqual(
      [30, 60, 120, 3600].map((retryAfterSeconds) => ({ retryAfterSeconds })),
    );
  });

  it("reports and drops a message with an invalid body, without its content", async () => {
    await consumeEngineBatch(batchOf(delivery("job", { type: "query.poll", queryId: "" })));

    expect(outcomes.get("job")).toBe("acknowledged");
    expect(reportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: { messageId: "job" },
    });
  });

  it("reports and drops a message no handler is registered for", async () => {
    await consumeEngineBatch(batchOf(delivery("job", messageOfType["digest.send"])), {});

    expect(outcomes.get("job")).toBe("acknowledged");
    expect(reportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: { type: "digest.send" },
    });
  });

  it("reports and drops a vendor error that cannot succeed on a retry", async () => {
    const failure = new VendorError("context.dev refused the key", {
      provider: "context_dev",
      retryable: false,
      code: "INVALID_KEY",
      status: httpStatus.UNAUTHORIZED,
    });

    await consumeEngineBatch(
      batchOf(delivery("job", messageOfType["query.poll"])),
      pollFailingWith(failure),
    );

    expect(outcomes.get("job")).toBe("acknowledged");
    expect(reportError).toHaveBeenCalledExactlyOnceWith(failure, {
      extra: { type: "query.poll", attempt: 1, queryId: "query-1" },
    });
  });

  it.each([
    { asked: 300, waited: 300 },
    { asked: 5, waited: 30 },
    { asked: 7200, waited: 3600 },
    { asked: null, waited: 30 },
  ])(
    "waits $waited seconds after a vendor asked for $asked",
    async ({ asked: retryAfterSeconds, waited }) => {
      await consumeEngineBatch(
        batchOf(delivery("job", messageOfType["query.poll"])),
        pollFailingWith(
          new VendorError("context.dev is rate limiting", {
            provider: "context_dev",
            retryable: true,
            status: httpStatus.TOO_MANY_REQUESTS,
            retryAfterSeconds,
          }),
        ),
      );

      expect(outcomes.get("job")).toEqual({ retryAfterSeconds: waited });
    },
  );
});

describe("the log line of a job", () => {
  async function lineOf(job: EngineMessage, work: () => Promise<void>): Promise<LoggedLine[]> {
    const lines = await captureConsoleLines(async () =>
      consumeEngineBatch(batchOf(delivery("job", job, 2)), { [job.type]: async () => work }),
    );

    return loggedLines(lines, "job");
  }

  const written = messageOfType["customer.write"];
  const line = { message: "job", type: "customer.write", productId: "product-1", attempt: 2 };

  it("says what the job was about, how it ended and how long it took", async () => {
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);

    const lines = await lineOf(written, async () => {
      now += 41_250.4;
    });

    expect(lines).toEqual([{ ...line, outcome: "done", ms: 41_250 }]);
    vi.mocked(performance.now).mockRestore();
  });

  it("tells a job that nobody may pay for from one that ran", async () => {
    access.isRefused = true;

    await expect(lineOf(written, async () => undefined)).resolves.toMatchObject([
      { ...line, outcome: "dropped" },
    ]);
  });

  it("names the failure by its first line only, without the data that follows it", async () => {
    const failure = new Error("The ideal customer has no job title\nwhere: jane@example.com");

    const lines = await lineOf(written, async () => Promise.reject(failure));

    expect(lines).toMatchObject([
      { ...line, outcome: "failed", error: "Error: The ideal customer has no job title" },
    ]);
  });

  it("names the limit that refused an unpaid job", async () => {
    const refusal = new BudgetRefusedError(
      { kind: "analysis", productId: "product-1", since: new Date(0) },
      "busy",
      { operation: "profile.targets", provider: "openrouter" },
    );

    const lines = await lineOf(written, async () => Promise.reject(refusal));

    expect(lines).toMatchObject([
      { ...line, outcome: "refused", error: expect.stringContaining("busy") },
    ]);
  });
});

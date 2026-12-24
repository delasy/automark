import type { Message, MessageBatch } from "@cloudflare/workers-types";
import { httpStatus } from "@huglead/shared/constants";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { JobHandlers } from "../../../src/engine/handlers.js";
import type { EngineMessage } from "../../../src/engine/messages.js";
import { allMessages, messageOfType } from "../../helpers/engine-messages.js";

interface ReportedScope {
  tags: Record<string, string>;
  userId: string | undefined;
}

const { reportedScopes } = vi.hoisted(() => ({ reportedScopes: new Array<ReportedScope>() }));

vi.mock("../../../src/lib/error-reporting.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../src/lib/error-reporting.js")>();
  const recordScope = (): void => {
    reportedScopes.push(
      actual.withErrorScope((scope) => ({ tags: scope.getTags(), userId: scope.getUserId() })),
    );
  };

  return { ...actual, reportError: vi.fn(recordScope), reportMessage: vi.fn(recordScope) };
});

const { consumeEngineBatch } = await import("../../../src/engine/consumer.js");
const { VendorError } = await import("../../../src/engine/vendor-error.js");
const { reportError, reportMessage, withErrorScope } =
  await import("../../../src/lib/error-reporting.js");

type Outcome = "acknowledged" | { retryAfterSeconds: number | undefined };

const outcomes = new Map<string, Outcome>();

function settle(id: string, outcome: Outcome): void {
  if (!outcomes.has(id)) {
    outcomes.set(id, outcome);
  }
}

function delivery(id: string, body: unknown, attempts = 1): Message {
  return {
    id,
    body,
    attempts,
    timestamp: new Date("2026-12-24T00:00:00.000Z"),
    ack: () => settle(id, "acknowledged"),
    retry: (options) => settle(id, { retryAfterSeconds: options?.delaySeconds }),
  };
}

function batchOf(...messages: Message[]): MessageBatch {
  const settleAll = (outcome: Outcome): void => {
    messages.forEach(({ id }) => settle(id, outcome));
  };

  return {
    messages,
    queue: "huglead-jobs",
    metadata: { metrics: { backlogBytes: 0, backlogCount: messages.length } },
    ackAll: () => settleAll("acknowledged"),
    retryAll: (options) => settleAll({ retryAfterSeconds: options?.delaySeconds }),
  };
}

function pollFailingWith(error: Error): JobHandlers {
  return {
    "query.poll": async () => async () => {
      throw error;
    },
  };
}

beforeEach(() => {
  outcomes.clear();
  reportedScopes.length = 0;
  vi.mocked(reportError).mockClear();
  vi.mocked(reportMessage).mockClear();
});

describe("consumeEngineBatch", () => {
  it("runs each of the seven messages through the handler of its type and acknowledges it", async () => {
    const handled: EngineMessage[] = [];
    const handle = async (message: EngineMessage): Promise<void> => {
      handled.push(message);
    };
    const load = async () => handle;

    await consumeEngineBatch(
      batchOf(...allMessages.map((message) => delivery(message.type, message))),
      {
        "profile.build": load,
        "query.poll": load,
        "query.collect": load,
        "signals.grade": load,
        "lead.enrich": load,
        "lead.draft": load,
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
      extra: { type: "query.poll", attempt: 1 },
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
      extra: { type: "query.poll", attempt: 1 },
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

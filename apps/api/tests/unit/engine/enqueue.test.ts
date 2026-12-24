import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enqueue, enqueueAll } from "../../../src/engine/enqueue.js";
import type { EngineMessage } from "../../../src/engine/messages.js";
import {
  env,
  failNextSend,
  resetCloudflareFakes,
  sentJobs,
} from "../../helpers/cloudflare-workers.js";
import { allMessages, messageOfType } from "../../helpers/engine-messages.js";

function polls(count: number): EngineMessage[] {
  return Array.from({ length: count }, (_, index) => ({
    type: "query.poll",
    queryId: `query-${String(index)}`,
  }));
}

beforeEach(() => {
  resetCloudflareFakes();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("enqueue", () => {
  it("sends each of the eight messages", async () => {
    for (const message of allMessages) {
      await enqueue(message);
    }

    expect(allMessages).toHaveLength(8);
    expect(sentJobs).toEqual(allMessages);
  });

  it("holds a message back for the delay it is given", async () => {
    const send = vi.spyOn(env.JOBS, "send");

    await enqueue(messageOfType["lead.draft"], { delaySeconds: 45 });

    expect(send).toHaveBeenCalledExactlyOnceWith(messageOfType["lead.draft"], { delaySeconds: 45 });
  });

  it("rejects when the queue refuses the message", async () => {
    failNextSend(new Error("queue unavailable"));

    await expect(enqueue(messageOfType["query.poll"])).rejects.toThrow("queue unavailable");
    expect(sentJobs).toEqual([]);
  });
});

describe("enqueueAll", () => {
  it("sends 250 messages in order, at most 100 at a time", async () => {
    const sendBatch = vi.spyOn(env.JOBS, "sendBatch");
    const messages = polls(250);

    await enqueueAll(messages);

    expect(sentJobs).toEqual(messages);
    expect(sendBatch.mock.calls.map(([batch]) => [...batch].length)).toEqual([100, 100, 50]);
  });

  it("sends nothing for an empty list", async () => {
    const sendBatch = vi.spyOn(env.JOBS, "sendBatch");

    await enqueueAll([]);

    expect(sendBatch).not.toHaveBeenCalled();
  });
});

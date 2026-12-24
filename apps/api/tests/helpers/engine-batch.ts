import type { Message, MessageBatch } from "@cloudflare/workers-types";

type Outcome = "acknowledged" | { retryAfterSeconds: number | undefined };

export const outcomes = new Map<string, Outcome>();

function settle(id: string, outcome: Outcome): void {
  if (!outcomes.has(id)) {
    outcomes.set(id, outcome);
  }
}

export function delivery(id: string, body: unknown, attempts = 1): Message {
  return {
    id,
    body,
    attempts,
    timestamp: new Date("2026-12-24T00:00:00.000Z"),
    ack: () => settle(id, "acknowledged"),
    retry: (options) => settle(id, { retryAfterSeconds: options?.delaySeconds }),
  };
}

export function batchOf(...messages: Message[]): MessageBatch {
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

import type {
  EngineMessage,
  EngineMessageOf,
  EngineMessageType,
} from "../../src/engine/messages.js";

type MessageOfEachType = { [T in EngineMessageType]: EngineMessageOf<T> };

export const messageOfType: MessageOfEachType = {
  "profile.build": { type: "profile.build", productId: "product-1" },
  "searches.extend": {
    type: "searches.extend",
    productId: "product-1",
    round: 2,
    queryIds: ["query-1", "query-2"],
  },
  "events.plan": { type: "events.plan", productId: "product-1" },
  "query.poll": { type: "query.poll", queryId: "query-1" },
  "query.collect": { type: "query.collect", queryId: "query-1", externalRunId: "run-1" },
  "signals.grade": {
    type: "signals.grade",
    productId: "product-1",
    signalIds: ["signal-1", "signal-2"],
  },
  "lead.enrich": { type: "lead.enrich", leadId: "lead-1" },
  "lead.draft": { type: "lead.draft", leadId: "lead-1" },
  "rejection.undone": {
    type: "rejection.undone",
    leadId: "lead-1",
    rejectedAt: "2026-12-24T08:00:00.000Z",
  },
  "digest.send": { type: "digest.send", organizationId: "organization-1" },
};

export const allMessages: readonly EngineMessage[] = Object.values(messageOfType);

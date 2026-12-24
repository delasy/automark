import type { SignalQuery } from "@huglead/db";

const CREATED_AT = new Date("2026-12-24T00:00:00.000Z");

export function signalQuery(data: Partial<SignalQuery> & Pick<SignalQuery, "spec">): SignalQuery {
  return {
    id: "query-1",
    fingerprint: "reddit:asking:orbit",
    source: "reddit",
    kind: "asking",
    status: "active",
    intervalMinutes: 180,
    nextRunAt: CREATED_AT,
    lastRunAt: null,
    lastLeadAt: null,
    cursor: null,
    externalMonitorId: null,
    runCount: 0,
    runsSinceLead: 0,
    failureCount: 0,
    signalCount: 0,
    leadCount: 0,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...data,
  };
}

export const competitorQuery: SignalQuery = signalQuery({
  spec: {
    type: "competitor",
    domain: "rival.example",
    linkedinUrl: "https://linkedin.example/company/rival",
  },
});

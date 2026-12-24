import { createHmac } from "node:crypto";

export const WEBHOOK_TEST_SECRET = "webhook-test-secret";

export function contextDevToken(queryId: string, secret: string = WEBHOOK_TEST_SECRET): string {
  return createHmac("sha256", secret).update(`context_dev:${queryId}`).digest("hex");
}

export function runCompletedEvent(runId: string, runType = "scheduled") {
  return {
    id: "evt_1",
    event: "run.completed",
    created_at: "2026-12-24T09:00:14.000Z",
    data: {
      run: {
        id: runId,
        status: "completed",
        monitor_id: "mon_1",
        run_type: runType,
        change_detected: true,
        change_id: "chg_1",
      },
      change: {
        detected_at: "2026-12-24T09:00:12.000Z",
        evidence: [
          { url: "https://forged.example/page", before: "", after: "Hiring a head of support" },
        ],
      },
    },
  };
}

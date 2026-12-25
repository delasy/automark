import { repositories, type SignalQuery } from "@huglead/db";
import { engineConstants } from "./constants.js";

export type PaceState = Pick<
  SignalQuery,
  "intervalMinutes" | "lastLeadAt" | "runCount" | "runsSinceLead" | "source"
>;

const { fastestIntervalMinutes, intervalStepsMinutes, slowDownAfterRuns, speedUpWithinRuns } =
  engineConstants;

export function nextInterval({
  intervalMinutes,
  lastLeadAt,
  runCount,
  runsSinceLead,
  source,
}: PaceState): number {
  const foundLead = lastLeadAt !== null && runsSinceLead <= speedUpWithinRuns;

  if (foundLead && runCount % speedUpWithinRuns === 0) {
    const fastest = fastestIntervalMinutes[source];
    return (
      intervalStepsMinutes.find((step) => step < intervalMinutes && step >= fastest) ??
      intervalMinutes
    );
  }

  if (runsSinceLead > 0 && runsSinceLead % slowDownAfterRuns === 0) {
    return intervalStepsMinutes.findLast((step) => step > intervalMinutes) ?? intervalMinutes;
  }

  return intervalMinutes;
}

export async function adjustPace(query: SignalQuery): Promise<void> {
  if (query.spec.type !== "phrase" && query.spec.type !== "competitor") {
    return;
  }

  const interval = nextInterval(query);

  if (interval !== query.intervalMinutes) {
    await repositories.signalQuery.moveInterval(query.id, query.intervalMinutes, interval);
  }
}

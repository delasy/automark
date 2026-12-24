import { repositories } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { claimOnce } from "../lib/claims.js";
import { reportError, reportMessage } from "../lib/error-reporting.js";
import { engineConstants } from "./constants.js";
import { reportFailure } from "./report-failure.js";

const { dailySpendAlarmMicros } = engineConstants;

async function readSpend(day: string): Promise<number | null> {
  try {
    return await repositories.providerUsage.costMicrosSince(new Date(day));
  } catch (err) {
    reportError(err, { extra: { phase: "engine_spend_read" } });
    return null;
  }
}

async function reportSpend(day: string, spentMicros: number): Promise<void> {
  if (await claimOnce(`engine:spend-alarm:${day}`, time.ONE_DAY)) {
    reportMessage("Vendor spend reached the daily alarm: searches run half as often", "error", {
      extra: { day, spentMicros, thresholdMicros: dailySpendAlarmMicros },
    });
  }
}

export async function isSpendAlarmOn(now: Date): Promise<boolean> {
  const day = now.toISOString().slice(0, 10);
  const spentMicros = await readSpend(day);

  if (spentMicros === null || spentMicros < dailySpendAlarmMicros) {
    return false;
  }

  await reportFailure("engine_spend_report", () => reportSpend(day, spentMicros));
  return true;
}

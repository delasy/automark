import { reportError, type ReportOptions } from "../lib/error-reporting.js";

export async function reportFailure(
  phase: string,
  run: () => Promise<void>,
  extra?: ReportOptions["extra"],
): Promise<void> {
  try {
    await run();
  } catch (err) {
    reportError(err, { extra: { ...extra, phase } });
  }
}

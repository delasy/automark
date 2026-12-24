import { reportError } from "../lib/error-reporting.js";

export async function reportFailure(phase: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (err) {
    reportError(err, { extra: { phase } });
  }
}

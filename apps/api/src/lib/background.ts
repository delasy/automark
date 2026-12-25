import { waitUntil } from "cloudflare:workers";
import { reportError } from "./error-reporting.js";

async function reportRejection(promise: Promise<unknown>, extra: Record<string, unknown>) {
  try {
    await promise;
  } catch (err) {
    reportError(err, { extra });
  }
}

export async function keepAlive<T>(work: Promise<T>): Promise<T> {
  waitUntil(Promise.allSettled([work]));
  return work;
}

export function runInBackground(promise: Promise<unknown>, extra: Record<string, unknown>): void {
  waitUntil(reportRejection(promise, extra));
}

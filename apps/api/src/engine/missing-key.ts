import { time } from "@huglead/shared/constants";
import { env } from "../env.js";
import { claimOnce } from "../lib/claims.js";
import { reportMessage } from "../lib/error-reporting.js";
import type { VendorSecret } from "./sources/registry.js";
import { VendorError } from "./vendor-error.js";
import { fitsInHeader } from "./vendors/vendor-request.js";

export function isMissingKey(error: unknown): boolean {
  return error instanceof VendorError && error.code === "missing_key";
}

export function hasUsableKey(secret: VendorSecret): boolean {
  const apiKey = env[secret];
  return apiKey !== undefined && fitsInHeader(apiKey);
}

export async function reportMissingKey(secret: VendorSecret): Promise<void> {
  if (await claimOnce(`engine:key-missing:${secret}`, time.ONE_DAY)) {
    reportMessage("Vendor calls are off: a secret is missing", "warning", {
      extra: { missing: [secret] },
    });
  }
}

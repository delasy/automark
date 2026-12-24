import { time } from "@huglead/shared/constants";
import { claimOnce } from "../lib/claims.js";
import { reportMessage } from "../lib/error-reporting.js";
import type { VendorSecret } from "./sources/registry.js";
import { VendorError } from "./vendor-error.js";

export function isMissingKey(error: unknown): boolean {
  return error instanceof VendorError && error.code === "missing_key";
}

export async function reportMissingKey(secret: VendorSecret): Promise<void> {
  if (await claimOnce(`engine:key-missing:${secret}`, time.ONE_DAY)) {
    reportMessage("Vendor calls are off: a secret is missing", "warning", {
      extra: { missing: [secret] },
    });
  }
}

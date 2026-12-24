import { reportError } from "../../lib/error-reporting.js";
import { isMissingKey, reportMissingKey } from "../missing-key.js";
import type { VendorError } from "../vendor-error.js";

export interface DraftIds {
  leadId: string;
  productId: string;
}

export async function reportWriterFailure(failure: VendorError, ids: DraftIds): Promise<void> {
  if (isMissingKey(failure)) {
    await reportMissingKey("OPENROUTER_API_KEY");
  } else {
    reportError(failure, { extra: { ...ids } });
  }
}

import type { Product } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import * as z from "zod";
import { reportError } from "../../lib/error-reporting.js";
import { assertPublicUrlWithDns } from "../../lib/web/ssrf.js";
import { isMissingKey } from "../missing-key.js";
import { currentUnpaidRun } from "../preview/unpaid-run.js";
import { cleanUntrustedText } from "../untrusted-text.js";
import { usageRecorder } from "../usage.js";
import { VendorError } from "../vendor-error.js";
import { contextDevClient, maxCredits } from "../vendors/context-dev.js";
import { profileConstants } from "./constants.js";

interface ReadOptions {
  scrapeMs: number;
  throwsRefusedKey: boolean;
  timeoutMs: number;
}

const BUILD_OPTIONS: ReadOptions = {
  scrapeMs: 45 * time.ONE_SECOND,
  throwsRefusedKey: false,
  timeoutMs: time.ONE_MINUTE,
};

const READER_FAILED = "INTERNAL_ERROR";

const ScrapeSchema = z.object({
  markdown: z.object({
    success: z.boolean().nullable(),
    data: z.string().nullish(),
    error_code: z.string().nullish().catch(null),
  }),
  metadata: z.object({ title: z.string().nullish(), description: z.string().nullish() }).nullish(),
});

function pageText({ markdown, metadata }: z.infer<typeof ScrapeSchema>): string | null {
  if (markdown.success !== true) {
    return null;
  }

  const parts = [metadata?.title, metadata?.description, markdown.data];
  const text = parts.filter(Boolean).join("\n\n");

  return cleanUntrustedText(text, profileConstants.pageTextMaxLength) || null;
}

const REFUSED_KEY_STATUSES: ReadonlySet<number | null> = new Set([
  httpStatus.UNAUTHORIZED,
  httpStatus.PAYMENT_REQUIRED,
  httpStatus.FORBIDDEN,
]);

function isKeyRefused(err: VendorError): boolean {
  return isMissingKey(err) || REFUSED_KEY_STATUSES.has(err.status);
}

export async function readSite(
  { description, id: productId, url }: Pick<Product, "description" | "id" | "url">,
  { scrapeMs, throwsRefusedKey, timeoutMs }: ReadOptions = BUILD_OPTIONS,
): Promise<string | null> {
  if (url === null || !(await assertPublicUrlWithDns(url)).ok) {
    return null;
  }

  try {
    const scrape = await contextDevClient(usageRecorder({ productId })).request({
      operation: "profile.scrape",
      highestCredits: maxCredits.scrape,
      method: "POST",
      path: "/web/scrape",
      body: {
        url,
        formats: { markdown: true },
        markdownParams: { includeLinks: false },
        timeoutOpts: { milliseconds: scrapeMs, behavior: "return-partial" },
      },
      schema: ScrapeSchema,
      timeoutMs,
    });

    if (scrape.markdown.error_code === READER_FAILED) {
      throw new VendorError("context_dev failed while it read the page", {
        code: READER_FAILED,
        provider: "context_dev",
        retryable: true,
      });
    }

    return pageText(scrape);
  } catch (err) {
    if (!(err instanceof VendorError)) {
      throw err;
    }

    const mustNameRefusal = throwsRefusedKey || currentUnpaidRun() === undefined;

    if (description === null && (err.retryable || (mustNameRefusal && isKeyRefused(err)))) {
      throw err;
    }

    reportError(err, { extra: { phase: "profile_scrape", productId } });
    return null;
  }
}

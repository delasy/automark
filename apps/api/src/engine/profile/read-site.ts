import type { Product } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import * as z from "zod";
import { reportError } from "../../lib/error-reporting.js";
import { assertPublicUrlWithDns } from "../../lib/web/ssrf.js";
import { cleanUntrustedText } from "../untrusted-text.js";
import { usageRecorder } from "../usage.js";
import { VendorError } from "../vendor-error.js";
import { contextDevClient, maxCredits } from "../vendors/context-dev.js";
import { profileConstants } from "./constants.js";

interface ReadLimits {
  scrapeMs: number;
  timeoutMs: number;
}

const BUILD_LIMITS: ReadLimits = { scrapeMs: 45 * time.ONE_SECOND, timeoutMs: time.ONE_MINUTE };

const ScrapeSchema = z.object({
  markdown: z.object({ success: z.boolean().nullable(), data: z.string().nullish() }),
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

export async function readSite(
  { description, id: productId, url }: Pick<Product, "description" | "id" | "url">,
  { scrapeMs, timeoutMs }: ReadLimits = BUILD_LIMITS,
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

    return pageText(scrape);
  } catch (err) {
    if (!(err instanceof VendorError) || (err.retryable && description === null)) {
      throw err;
    }

    reportError(err, { extra: { phase: "profile_scrape", productId } });
    return null;
  }
}

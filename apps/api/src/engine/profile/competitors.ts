import type { Product } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import * as z from "zod";
import { reportError } from "../../lib/error-reporting.js";
import { assertPublicUrl } from "../../lib/web/ssrf.js";
import { competitorDomain } from "../fingerprint.js";
import { canonicalProfileUrl } from "../person.js";
import { usageRecorder } from "../usage.js";
import { VendorError } from "../vendor-error.js";
import { contextDevClient } from "../vendors/context-dev.js";
import { profileConstants } from "./constants.js";
import { cleanProfileText } from "./profile-text.js";

export interface ProposedCompetitor {
  domain: string;
  name: string;
}

interface CompetitorPage {
  linkedinUrl: string | null;
  name: string | null;
}

type Competitor = Product["competitors"][number];

const LINKEDIN_COMPANY_URL = /^https:\/\/linkedin\.com\/company\/[^/]+$/;
const LOOKUP_TIMEOUT_MS = 12 * time.ONE_SECOND;
const UNKNOWN_DOMAIN_CODES: ReadonlySet<string | null> = new Set([
  "NOT_FOUND",
  "WEBSITE_NOT_FOUND",
]);

const BrandSchema = z.object({
  brand: z
    .object({
      name: z.string().nullish(),
      socials: z.object({ linkedin: z.string().nullish() }).nullish(),
    })
    .nullish(),
});

function companyPageUrl(url: string | null | undefined): string | null {
  const canonicalUrl = canonicalProfileUrl(url ?? "");
  return canonicalUrl !== null && LINKEDIN_COMPANY_URL.test(canonicalUrl) ? canonicalUrl : null;
}

export async function lookUpCompetitorPage(
  domain: string,
  productId: string,
): Promise<CompetitorPage | null> {
  try {
    const { brand } = await contextDevClient(usageRecorder({ productId })).request({
      operation: "profile.competitor",
      method: "POST",
      path: "/brand",
      body: {
        type: "by_domain",
        domain,
        timeoutOpts: { milliseconds: time.TEN_SECONDS, behavior: "return-partial" },
      },
      schema: BrandSchema,
      timeoutMs: LOOKUP_TIMEOUT_MS,
    });

    return {
      linkedinUrl: companyPageUrl(brand?.socials?.linkedin),
      name: cleanProfileText(brand?.name ?? "", profileConstants.nameMaxLength) || null,
    };
  } catch (err) {
    if (err instanceof VendorError && UNKNOWN_DOMAIN_CODES.has(err.code)) {
      return null;
    }

    reportError(err, { extra: { phase: "profile_competitor", productId } });
    return { linkedinUrl: null, name: null };
  }
}

export function publicCompetitorDomain(website: string): string | null {
  const domain = competitorDomain(website);
  return domain !== null && assertPublicUrl(`https://${domain}`).ok ? domain : null;
}

function usableCompetitors(
  proposed: readonly ProposedCompetitor[],
  productUrl: string,
): ProposedCompetitor[] {
  const ownDomain = competitorDomain(productUrl);
  const names = new Map<string, string>();

  for (const competitor of proposed) {
    const domain = publicCompetitorDomain(competitor.domain);
    const name = cleanProfileText(competitor.name, profileConstants.nameMaxLength);

    if (domain !== null && domain !== ownDomain && name !== "" && !names.has(domain)) {
      names.set(domain, name);
    }
  }

  return Array.from(names, ([domain, name]) => ({ domain, name })).slice(
    0,
    profileConstants.maxCompetitors,
  );
}

export async function lookUpCompetitors(
  proposed: readonly ProposedCompetitor[],
  { id: productId, url }: Pick<Product, "id" | "url">,
): Promise<Competitor[]> {
  const competitors = await Promise.all(
    usableCompetitors(proposed, url).map(async (competitor) => {
      const page = await lookUpCompetitorPage(competitor.domain, productId);
      return page === null ? [] : [{ ...competitor, linkedinUrl: page.linkedinUrl }];
    }),
  );

  return competitors.flat();
}

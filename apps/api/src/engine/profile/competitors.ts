import type { Product } from "@huglead/db";
import { productLimits, time } from "@huglead/shared/constants";
import { hostWithoutWww, publicHostName, xOwnPages } from "@huglead/shared/utils";
import * as z from "zod";
import { reportError } from "../../lib/error-reporting.js";
import { competitorDomain, textTerms } from "../fingerprint.js";
import { canonicalProfileUrl } from "../person.js";
import { isSameCompanyName } from "../targeting/company-name.js";
import { usageRecorder } from "../usage.js";
import { VendorError } from "../vendor-error.js";
import { contextDevClient, maxCredits } from "../vendors/context-dev.js";
import { OptionalTextSchema } from "../vendors/vendor-answer.js";
import { parseWebUrl } from "../web-url.js";
import { profileConstants } from "./constants.js";
import { cleanProfileText } from "./profile-text.js";

export interface ProposedCompetitor {
  domain: string;
  name: string;
}

interface CompanyPages {
  linkedinUrl: string | null;
  name: string | null;
  xHandle: string | null;
}

export type CompanyIdentity = Pick<
  Product["competitors"][number],
  "domain" | "linkedinUrl" | "name"
>;

type BrandLookup = { type: "by_domain"; domain: string } | { type: "by_name"; name: string };
type Competitor = Product["competitors"][number];

const LINKEDIN_COMPANY_URL = /^https:\/\/linkedin\.com\/company\/[^/]+$/;
const X_PROFILE_URL = /^https:\/\/x\.com\/(\w+)$/;
const ONE_SEGMENT_PATH = /^\/[^/]+\/?$/;
const LOOKUP_TIMEOUT_MS = 12 * time.ONE_SECOND;
const UNKNOWN_BRAND_CODES: ReadonlySet<string | null> = new Set(["NOT_FOUND", "WEBSITE_NOT_FOUND"]);
const BRAND_NAME_MIN_LENGTH = 3;
const BRAND_NAME_MAX_LENGTH = 30;

const BrandSchema = z.object({
  brand: z
    .object({
      domain: z.string().nullish(),
      name: z.string().nullish(),
      socials: z.object({ linkedin: z.string().nullish(), x: OptionalTextSchema }).nullish(),
    })
    .nullish(),
  partial: z.boolean().nullish(),
});

type BrandAnswer = z.infer<typeof BrandSchema>;
type Brand = BrandAnswer["brand"];

export function companyPageUrl(url: string | null | undefined): string | null {
  const canonicalUrl = canonicalProfileUrl(url ?? "");
  return canonicalUrl !== null && LINKEDIN_COMPANY_URL.test(canonicalUrl) ? canonicalUrl : null;
}

function xHandleOf(url: string | null | undefined): string | null {
  const isOnePage = ONE_SEGMENT_PATH.test(parseWebUrl(url ?? "")?.pathname ?? "");
  const handle = X_PROFILE_URL.exec(canonicalProfileUrl(url ?? "") ?? "")?.[1];

  return !isOnePage || handle === undefined || xOwnPages.has(handle) ? null : handle;
}

async function lookUpBrand(
  operation: string,
  lookup: BrandLookup,
  productId: string,
): Promise<BrandAnswer> {
  return contextDevClient(usageRecorder({ productId })).request({
    operation,
    highestCredits: maxCredits.brand,
    method: "POST",
    path: "/brand",
    body: {
      ...lookup,
      timeoutOpts: { milliseconds: time.TEN_SECONDS, behavior: "return-partial" },
    },
    schema: BrandSchema,
    timeoutMs: LOOKUP_TIMEOUT_MS,
  });
}

function isUnknownBrand(err: unknown): boolean {
  return err instanceof VendorError && UNKNOWN_BRAND_CODES.has(err.code);
}

async function lookUpCompanyPages(
  operation: string,
  domain: string,
  productId: string,
): Promise<CompanyPages | null> {
  try {
    const { brand } = await lookUpBrand(operation, { type: "by_domain", domain }, productId);

    return {
      linkedinUrl: companyPageUrl(brand?.socials?.linkedin),
      name: cleanProfileText(brand?.name ?? "", productLimits.name.MAX_LENGTH) || null,
      xHandle: xHandleOf(brand?.socials?.x),
    };
  } catch (err) {
    if (isUnknownBrand(err)) {
      return null;
    }

    reportError(err, { extra: { phase: operation.replace(".", "_"), productId } });
    return { linkedinUrl: null, name: null, xHandle: null };
  }
}

export async function lookUpCompetitorPages(
  domain: string,
  productId: string,
): Promise<CompanyPages | null> {
  return lookUpCompanyPages("profile.competitor", domain, productId);
}

export async function lookUpOwnPages(
  website: string,
  productId: string,
): Promise<CompanyPages | null> {
  return lookUpCompanyPages("profile.company", hostWithoutWww(new URL(website)), productId);
}

export function publicCompetitorDomain(website: string): string | null {
  return publicHostName(competitorDomain(website) ?? "");
}

export function hasSameWords(left: string, right: string): boolean {
  return textTerms(left).join(" ") === textTerms(right).join(" ");
}

function hasBrandName(name: string): boolean {
  return name.length >= BRAND_NAME_MIN_LENGTH && name.length <= BRAND_NAME_MAX_LENGTH;
}

function isBrandOf(brand: Brand, { domain, linkedinUrl, name }: CompanyIdentity): boolean {
  if (domain !== null) {
    return true;
  }

  const page = companyPageUrl(brand?.socials?.linkedin);

  return page === null || linkedinUrl === null
    ? isSameCompanyName(brand?.name ?? "", name)
    : page === linkedinUrl;
}

export async function lookUpXAccount(
  company: CompanyIdentity,
  productId: string,
): Promise<string | null> {
  const { domain, name } = company;

  if (domain === null && !hasBrandName(name)) {
    return null;
  }

  const lookup: BrandLookup =
    domain === null ? { type: "by_name", name } : { type: "by_domain", domain };

  try {
    const { brand, partial } = await lookUpBrand("profile.x_account", lookup, productId);
    const xHandle = isBrandOf(brand, company) ? xHandleOf(brand?.socials?.x) : null;

    if (xHandle === null && partial === true) {
      throw new VendorError("context_dev profile.x_account did not finish the brand in time", {
        provider: "context_dev",
        retryable: true,
      });
    }

    return xHandle;
  } catch (err) {
    if (isUnknownBrand(err)) {
      return null;
    }

    throw err;
  }
}

export async function lookUpCompanyDomain(
  name: string,
  productId: string,
  isSameName = hasSameWords,
): Promise<string | null> {
  if (!hasBrandName(name)) {
    return null;
  }

  try {
    const { brand } = await lookUpBrand("signals.company", { type: "by_name", name }, productId);

    return isSameName(brand?.name ?? "", name) ? publicCompetitorDomain(brand?.domain ?? "") : null;
  } catch (err) {
    if (!isUnknownBrand(err)) {
      reportError(err, { extra: { phase: "signal_company", productId } });
    }

    return null;
  }
}

function usableCompetitors(
  proposed: readonly ProposedCompetitor[],
  productUrl: string | null,
): ProposedCompetitor[] {
  const ownDomain = competitorDomain(productUrl);
  const names = new Map<string, string>();

  for (const competitor of proposed) {
    const domain = publicCompetitorDomain(competitor.domain);
    const name = cleanProfileText(competitor.name, productLimits.name.MAX_LENGTH);

    if (domain !== null && domain !== ownDomain && name !== "" && !names.has(domain)) {
      names.set(domain, name);
    }
  }

  return Array.from(names, ([domain, name]) => ({ domain, name })).slice(
    0,
    profileConstants.maxCompetitors,
  );
}

function withUnsharedPage(
  competitor: Competitor,
  index: number,
  competitors: readonly Competitor[],
): Competitor {
  const { linkedinUrl } = competitor;
  const first = competitors.findIndex((other) => other.linkedinUrl === linkedinUrl);

  return first === index ? competitor : { ...competitor, linkedinUrl: null };
}

export async function lookUpCompetitors(
  proposed: readonly ProposedCompetitor[],
  { id: productId, url }: Pick<Product, "id" | "url">,
): Promise<Competitor[]> {
  const competitors = await Promise.all(
    usableCompetitors(proposed, url).map(async (competitor) => {
      const pages = await lookUpCompetitorPages(competitor.domain, productId);
      return pages === null
        ? []
        : [{ ...competitor, linkedinUrl: pages.linkedinUrl, xHandle: pages.xHandle }];
    }),
  );

  return competitors.flat().map(withUnsharedPage);
}

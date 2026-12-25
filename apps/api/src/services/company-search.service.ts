import { time } from "@huglead/shared/constants";
import {
  type CompanyMatchDto,
  CompanyMatchSchema,
  type CompanySearchDto,
} from "@huglead/shared/dtos";
import * as z from "zod";
import { hashOf } from "../engine/preview/limit-keys.js";
import { reportFailure } from "../engine/report-failure.js";
import { claimOnce, readClaim, releaseClaim } from "../lib/claims.js";
import { reportError } from "../lib/error-reporting.js";
import { JsonTextSchema } from "../lib/json-text.js";
import { askVendor, findSetup, type SetupRequest } from "./setup-request.js";

export interface CompanySearchServiceDeps {
  searchCompanies: (query: string, productId: string) => Promise<CompanyMatchDto[]>;
}

const CACHE_PHASE = "company_search_cache";
const MAX_COMPANIES = 8;

const CachedCompaniesSchema = JsonTextSchema.pipe(z.array(CompanyMatchSchema).max(MAX_COMPANIES));

async function readCache(key: string): Promise<string | null> {
  try {
    return await readClaim(key);
  } catch (err) {
    reportError(err, { extra: { phase: CACHE_PHASE } });
    return null;
  }
}

async function writeCache(
  key: string,
  unusable: string | null,
  companies: readonly CompanyMatchDto[],
): Promise<void> {
  if (unusable !== null) {
    await releaseClaim(key, unusable);
  }

  const lifetimeMs = companies.length === 0 ? time.ONE_DAY : time.ONE_WEEK;
  await claimOnce(key, lifetimeMs, JSON.stringify(companies));
}

export class CompanySearchService {
  public constructor(private readonly deps: CompanySearchServiceDeps) {}

  public async search(request: SetupRequest, query: string): Promise<CompanySearchDto> {
    const setup = await findSetup(request);

    if (setup === null) {
      return { reason: "not_allowed", status: "refused" };
    }

    const cacheKey = `onboarding:company-search:${hashOf(query)}`;
    const stored = await readCache(cacheKey);
    const cached = CachedCompaniesSchema.safeParse(stored);

    if (cached.success) {
      return { companies: cached.data, status: "found" };
    }

    const outcome = await askVendor(request, setup, {
      ask: () => this.deps.searchCompanies(query, setup.product.id),
      name: "companySearch",
      secrets: ["TREG_TOKEN"],
    });

    if (outcome.status === "refused") {
      return outcome;
    }

    const companies = outcome.answer.slice(0, MAX_COMPANIES);
    await reportFailure(CACHE_PHASE, () => writeCache(cacheKey, stored, companies));

    return { companies, status: "found" };
  }
}

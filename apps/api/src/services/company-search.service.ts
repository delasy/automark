import { time } from "@huglead/shared/constants";
import {
  type CompanyMatchDto,
  CompanyMatchSchema,
  type CompanySearchDto,
  type CompanyXAccountDto,
} from "@huglead/shared/dtos";
import * as z from "zod";
import { hashOf } from "../engine/preview/limit-keys.js";
import type { CompanyIdentity } from "../engine/profile/competitors.js";
import { reportFailure } from "../engine/report-failure.js";
import type { VendorSecret } from "../engine/sources/registry.js";
import { claimOnce, readClaim, releaseClaim } from "../lib/claims.js";
import { reportError } from "../lib/error-reporting.js";
import { JsonTextSchema } from "../lib/json-text.js";
import { askVendor, findSetup, type SetupRefusal, type SetupRequest } from "./setup-request.js";

export interface CompanySearchServiceDeps {
  lookUpXAccount: (company: CompanyIdentity, productId: string) => Promise<string | null>;
  searchCompanies: (query: string, productId: string) => Promise<CompanyMatchDto[]>;
}

interface Lookup<Answer> {
  ask: (productId: string) => Promise<Answer>;
  cacheKey: string;
  isEmpty: (answer: Answer) => boolean;
  schema: z.ZodType<Answer>;
  secret: VendorSecret;
}

type LookupOutcome<Answer> =
  | { answer: Answer; status: "answered" }
  | SetupRefusal<"limit_reached" | "not_allowed" | "unavailable">;

const CACHE_PHASE = "company_search_cache";
const MAX_COMPANIES = 8;

const CompaniesSchema = z.array(CompanyMatchSchema).max(MAX_COMPANIES);
const XAccountSchema = z.string().nullable();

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
  answer: unknown,
  lifetimeMs: number,
): Promise<void> {
  if (unusable !== null) {
    await releaseClaim(key, unusable);
  }

  await claimOnce(key, lifetimeMs, JSON.stringify(answer));
}

async function lookUp<Answer>(
  request: SetupRequest,
  { ask, cacheKey, isEmpty, schema, secret }: Lookup<Answer>,
): Promise<LookupOutcome<Answer>> {
  const setup = await findSetup(request);

  if (setup === null) {
    return { reason: "not_allowed", status: "refused" };
  }

  const stored = await readCache(cacheKey);
  const cached = JsonTextSchema.pipe(schema).safeParse(stored);

  if (cached.success) {
    return { answer: cached.data, status: "answered" };
  }

  const outcome = await askVendor(request, setup, {
    ask: () => ask(setup.product.id),
    name: "companySearch",
    secrets: [secret],
  });

  if (outcome.status === "answered") {
    const { answer } = outcome;
    const lifetimeMs = isEmpty(answer) ? time.ONE_DAY : time.ONE_WEEK;
    await reportFailure(CACHE_PHASE, () => writeCache(cacheKey, stored, answer, lifetimeMs));
  }

  return outcome;
}

export class CompanySearchService {
  public constructor(private readonly deps: CompanySearchServiceDeps) {}

  public async search(request: SetupRequest, query: string): Promise<CompanySearchDto> {
    const outcome = await lookUp(request, {
      ask: async (productId) =>
        (await this.deps.searchCompanies(query, productId)).slice(0, MAX_COMPANIES),
      cacheKey: `onboarding:company-search:${hashOf(query)}`,
      isEmpty: (companies) => companies.length === 0,
      schema: CompaniesSchema,
      secret: "TREG_TOKEN",
    });

    return outcome.status === "refused" ? outcome : { companies: outcome.answer, status: "found" };
  }

  public async findXAccount(
    request: SetupRequest,
    company: CompanyIdentity,
  ): Promise<CompanyXAccountDto> {
    const { domain, linkedinUrl, name } = company;
    const outcome = await lookUp(request, {
      ask: async (productId) => this.deps.lookUpXAccount(company, productId),
      cacheKey: `onboarding:x-account:${hashOf(JSON.stringify([name.toLowerCase(), domain, linkedinUrl]))}`,
      isEmpty: (handle) => handle === null,
      schema: XAccountSchema,
      secret: "CONTEXT_DEV_API_KEY",
    });

    return outcome.status === "refused" ? outcome : { status: "found", xHandle: outcome.answer };
  }
}

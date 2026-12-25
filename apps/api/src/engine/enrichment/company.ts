import {
  type Company,
  type CompanyFacts,
  type CompanyIdentity,
  type LeadWithContext,
  type Person,
  repositories,
  type Signal,
  SignalKind,
  type SignalQuery,
} from "@huglead/db";
import { time } from "@huglead/shared/constants";
import * as z from "zod";
import { env } from "../../env.js";
import { claimOnce, releaseClaim } from "../../lib/claims.js";
import { reportError } from "../../lib/error-reporting.js";
import { organizationPlanService } from "../../services/organization-plan.service.js";
import { engineConstants } from "../constants.js";
import { competitorDomain, hashOf, textTerms } from "../fingerprint.js";
import { statedEmployer } from "../grading/headline-jobs.js";
import { reportMissingKey } from "../missing-key.js";
import { currentUnpaidRun } from "../preview/unpaid-run.js";
import { companyPagesFor, companySearchMaxMicros } from "../profile/company-search.js";
import { companyPageUrl } from "../profile/competitors.js";
import { reservedTreg } from "../reserved-treg.js";
import { companyTerms, isSameCompanyName } from "../targeting/company-name.js";
import { cleanUntrustedField } from "../untrusted-text.js";
import { usageRecorder } from "../usage.js";
import { VendorError } from "../vendor-error.js";
import { COST_MICROS_PER_USD, type TregClient, tregClient } from "../vendors/treg.js";
import { OptionalTextSchema } from "../vendors/vendor-answer.js";

interface KnownCompany {
  domain: string | null;
  id: string | null;
  linkedinUrl: string | null;
  name: string | null;
}

interface NamedEmployer {
  id: string;
  name: string;
  profileUrl: string;
}

interface PaidLookup {
  attempt: Pick<SignalQuery, "id" | "nextRunAt">;
  maxCostMicros: number;
  productId: string;
  reservation: string;
}

export type CompanyLookup = "asked_by_another_lead" | "named_by_another_lead" | "settled";

interface LeadCompanyFields {
  person: Pick<Person, "company" | "companyId"> | null;
  personKey: string;
  topSignal: Pick<
    Signal,
    "authorHeadline" | "companyDomain" | "companyName" | "kind" | "parentUrl"
  > | null;
}

export const COMPANY_CLAIM_MS = time.FIVE_MINUTES;

const ENDPOINT = "treg.companies.enrich";
const GENERIC_NAME_WORDS: ReadonlySet<string> = new Set([
  "and",
  "co",
  "company",
  "corp",
  "corporation",
  "gmbh",
  "group",
  "inc",
  "limited",
  "llc",
  "ltd",
  "of",
  "the",
]);

const CompanyAnswerSchema = z.object({
  output: z.object({
    name: OptionalTextSchema,
    domain: OptionalTextSchema,
    website: OptionalTextSchema,
    linkedin_url: OptionalTextSchema,
    industry: OptionalTextSchema,
    company_type: OptionalTextSchema,
    employees: z
      .union([z.string(), z.number().transform(String)])
      .nullable()
      .catch(null),
    location: OptionalTextSchema,
    country: OptionalTextSchema,
    description: OptionalTextSchema,
  }),
});

type CompanyAnswer = z.infer<typeof CompanyAnswerSchema>["output"];

export function knownCompanyOf({ person, personKey, topSignal }: LeadCompanyFields): KnownCompany {
  if (topSignal?.kind === SignalKind.job_change) {
    const domain = competitorDomain(topSignal.companyDomain ?? "");

    if (domain !== null || topSignal.companyName !== null) {
      return { domain, id: null, linkedinUrl: null, name: topSignal.companyName };
    }
  }

  const hiringPage = topSignal?.kind === SignalKind.hiring ? topSignal.parentUrl : null;

  return {
    domain: null,
    id: person?.companyId ?? null,
    linkedinUrl: companyPageUrl(hiringPage) ?? companyPageUrl(personKey),
    name:
      person?.company ??
      topSignal?.companyName ??
      statedEmployer(topSignal?.authorHeadline ?? null),
  };
}

function nameWords(name: string): string[] {
  return textTerms(name).filter((word) => !GENERIC_NAME_WORDS.has(word));
}

function sharesName({ name }: Company, knownName: string | null): boolean {
  const known = new Set(nameWords(knownName ?? ""));
  const words = nameWords(name ?? "");

  return known.size === 0 || words.length === 0 || words.some((word) => known.has(word));
}

export async function companiesOf(
  leads: ReadonlyArray<LeadCompanyFields & Pick<LeadWithContext, "id">>,
): Promise<Map<string, Company>> {
  const known = leads.map((lead) => ({ leadId: lead.id, ...knownCompanyOf(lead) }));
  const companies = await repositories.company.listByKeys({
    domains: [...new Set(known.flatMap(({ domain }) => domain ?? []))],
    ids: [...new Set(known.flatMap(({ id }) => id ?? []))],
    linkedinUrls: [...new Set(known.flatMap(({ linkedinUrl }) => linkedinUrl ?? []))],
  });

  return new Map(
    known.flatMap(({ domain, id, leadId, linkedinUrl, name }) => {
      const company =
        companies.find((candidate) => candidate.id === id) ??
        companies.find((candidate) => domain !== null && candidate.domain === domain) ??
        companies.find(
          (candidate) => linkedinUrl !== null && candidate.linkedinUrl === linkedinUrl,
        );

      return company !== undefined && sharesName(company, name) ? [[leadId, company]] : [];
    }),
  );
}

function identityOf({ domain, linkedinUrl }: KnownCompany): CompanyIdentity | null {
  if (domain !== null) {
    return { domain };
  }

  return linkedinUrl === null ? null : { linkedinUrl };
}

async function storedCompanyOf(lead: LeadWithContext): Promise<Company | null> {
  const known = knownCompanyOf(lead);
  const stored = known.id === null ? null : await repositories.company.findById(known.id);
  const identity = identityOf(known);

  return stored ?? (identity === null ? null : repositories.company.findOrCreate(identity));
}

function answeredDomain({ domain, website }: CompanyAnswer): string | null {
  return competitorDomain(domain ?? "") ?? competitorDomain(website ?? "");
}

function isAbout(company: Company, answer: CompanyAnswer): boolean {
  return company.domain === null
    ? companyPageUrl(answer.linkedin_url) === company.linkedinUrl
    : answeredDomain(answer) === company.domain;
}

function toFacts(answer: CompanyAnswer): CompanyFacts {
  return {
    country: cleanUntrustedField(answer.country),
    description: cleanUntrustedField(answer.description),
    industry: cleanUntrustedField(answer.industry),
    location: cleanUntrustedField(answer.location),
    name: cleanUntrustedField(answer.name),
    size: cleanUntrustedField(answer.employees),
    type: cleanUntrustedField(answer.company_type),
  };
}

async function usableAnswer<T>(company: Company, ask: () => Promise<T>): Promise<T | null> {
  try {
    return await ask();
  } catch (err) {
    if (!(err instanceof VendorError) || err.code !== "invalid_response" || err.retryable) {
      throw err;
    }

    reportError(err, { extra: { phase: "company_answer", companyId: company.id } });
    return null;
  }
}

async function lookupClient({ productId, ...call }: PaidLookup): Promise<TregClient | null> {
  return currentUnpaidRun() === undefined
    ? reservedTreg({
        ...call,
        calls: 1,
        monthlyMaxMicros: engineConstants.companyLookup.monthlyMaxMicros,
        operation: ENDPOINT,
        productId,
      })
    : tregClient(call.attempt, usageRecorder({ productId }));
}

async function askAbout(company: Company, productId: string): Promise<void> {
  const { maxCostMicros } = engineConstants.companyLookup;
  const treg = await lookupClient({
    attempt: { id: company.id, nextRunAt: company.createdAt },
    maxCostMicros,
    productId,
    reservation: `company:${company.id}:${productId}`,
  });

  if (treg === null) {
    return;
  }

  const answer = await usableAnswer(company, () =>
    treg.request({
      endpoint: ENDPOINT,
      method: "POST",
      params:
        company.domain === null
          ? { linkedin_url: String(company.linkedinUrl) }
          : { domain: company.domain },
      maxCostUsd: maxCostMicros / COST_MICROS_PER_USD,
      item: "company",
      route: "flash",
      schema: CompanyAnswerSchema,
    }),
  );
  const output = answer?.output ?? null;
  const isFound = output !== null && output.name !== null && isAbout(company, output);

  await repositories.company.saveLookup(company.id, {
    domain: isFound ? answeredDomain(output) : null,
    enrichedAt: new Date(),
    facts: isFound ? toFacts(output) : null,
    linkedinUrl: isFound ? companyPageUrl(output.linkedin_url) : null,
  });
}

export function namedEmployerOf(lead: LeadWithContext): NamedEmployer | null {
  const { name } = knownCompanyOf(lead);
  const { person, topSignal } = lead;

  return name === null || person === null || topSignal?.kind === SignalKind.job_change
    ? null
    : {
        id: hashOf([lead.productId, companyTerms(name)]),
        name,
        profileUrl: person.profileUrl,
      };
}

async function companyNamed(
  { productId }: LeadWithContext,
  { id, name, profileUrl }: NamedEmployer,
): Promise<Company | null> {
  const day = Math.floor(Date.now() / time.ONE_DAY);
  const treg = await lookupClient({
    attempt: { id, nextRunAt: new Date(day * time.ONE_DAY) },
    maxCostMicros: companySearchMaxMicros,
    productId,
    reservation: `company-name:${id}:${String(day)}`,
  });

  if (treg === null) {
    return null;
  }

  const pages = await companyPagesFor(name, treg);
  const sameName = pages.filter((found) => isSameCompanyName(found.name, name));
  const linkedinUrl = companyPageUrl(sameName[0]?.linkedinUrl);

  if (linkedinUrl === null || sameName.length > 1) {
    console.log(
      JSON.stringify({
        message: "company_name_unclear",
        productId,
        pages: pages.length,
        sameName: sameName.length,
      }),
    );
    return null;
  }

  const company = await repositories.company.findOrCreate({ linkedinUrl });
  await repositories.person.linkCompanyIfNone(profileUrl, company.id);

  return company;
}

async function inTurnFor(
  claimKey: string,
  whenBusy: CompanyLookup,
  ask: () => Promise<CompanyLookup>,
): Promise<CompanyLookup> {
  if (!(await claimOnce(claimKey, COMPANY_CLAIM_MS))) {
    return whenBusy;
  }

  try {
    return await ask();
  } finally {
    await releaseClaim(claimKey);
  }
}

async function lookUpFacts(company: Company | null, productId: string): Promise<CompanyLookup> {
  if (company === null || company.enrichedAt !== null) {
    return "settled";
  }

  return inTurnFor(`engine:company:${company.id}`, "asked_by_another_lead", async () => {
    await askAbout(company, productId);
    return "settled";
  });
}

export async function lookUpCompany(lead: LeadWithContext): Promise<CompanyLookup> {
  const stored = await storedCompanyOf(lead);
  const employer = stored === null ? namedEmployerOf(lead) : null;

  if (stored === null ? employer === null : stored.enrichedAt !== null) {
    return "settled";
  }

  if (currentUnpaidRun() === undefined) {
    const { accessState } = await organizationPlanService.getPlanView(lead.organizationId);

    if (accessState !== "normal") {
      return "settled";
    }
  }

  if (env.TREG_TOKEN === undefined) {
    await reportMissingKey("TREG_TOKEN");
    return "settled";
  }

  return employer === null
    ? lookUpFacts(stored, lead.productId)
    : inTurnFor(`engine:company-name:${employer.id}`, "named_by_another_lead", async () =>
        lookUpFacts(await companyNamed(lead, employer), lead.productId),
      );
}

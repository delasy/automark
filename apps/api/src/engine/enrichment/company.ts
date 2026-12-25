import {
  type Company,
  type CompanyFacts,
  type CompanyIdentity,
  type LeadWithContext,
  repositories,
  SignalKind,
} from "@huglead/db";
import { time } from "@huglead/shared/constants";
import * as z from "zod";
import { claimOnce, releaseClaim } from "../../lib/claims.js";
import { organizationPlanService } from "../../services/organization-plan.service.js";
import { engineConstants } from "../constants.js";
import { competitorDomain, textTerms } from "../fingerprint.js";
import { companyPageUrl } from "../profile/competitors.js";
import { reservedTreg } from "../reserved-treg.js";
import { cleanUntrustedField } from "../untrusted-text.js";
import { COST_MICROS_PER_USD } from "../vendors/treg.js";
import { OptionalTextSchema } from "../vendors/vendor-answer.js";

interface KnownCompany {
  domain: string | null;
  id: string | null;
  linkedinUrl: string | null;
  name: string | null;
}

type LeadCompanyFields = Pick<LeadWithContext, "person" | "personKey" | "topSignal">;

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
  const domain = competitorDomain(topSignal?.companyDomain ?? "");
  const hiringPage = topSignal?.kind === SignalKind.hiring ? topSignal.parentUrl : null;
  const linkedinUrl = companyPageUrl(hiringPage) ?? companyPageUrl(personKey);
  const names = [person?.company ?? null, topSignal?.companyName ?? null];
  const isNewEmployer =
    topSignal?.kind === SignalKind.job_change &&
    (topSignal.companyName !== null || domain !== null);

  return {
    domain,
    id: isNewEmployer ? null : (person?.companyId ?? null),
    linkedinUrl,
    name: (isNewEmployer ? topSignal.companyName : names.find((name) => name !== null)) ?? null,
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

function isAboutAnother(company: Company, answer: CompanyAnswer): boolean {
  const domain = answeredDomain(answer);
  const linkedinUrl = companyPageUrl(answer.linkedin_url);

  return company.domain === null
    ? linkedinUrl !== null && linkedinUrl !== company.linkedinUrl
    : domain !== null && domain !== company.domain;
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

async function askAbout(company: Company, productId: string): Promise<void> {
  const { maxCostMicros, monthlyMaxMicros } = engineConstants.companyLookup;
  const treg = await reservedTreg({
    attempt: { id: company.id, nextRunAt: company.createdAt },
    calls: 1,
    maxCostMicros,
    monthlyMaxMicros,
    operation: ENDPOINT,
    productId,
    reservation: `company:${company.id}:${productId}`,
  });

  if (treg === null) {
    return;
  }

  const answer = await treg.request({
    endpoint: ENDPOINT,
    method: "POST",
    params:
      company.domain === null
        ? { linkedin_url: company.linkedinUrl ?? "" }
        : { domain: company.domain },
    maxCostUsd: maxCostMicros / COST_MICROS_PER_USD,
    item: "company",
    route: "flash",
    schema: CompanyAnswerSchema,
  });
  const output = answer?.output ?? null;
  const isFound = output !== null && output.name !== null && !isAboutAnother(company, output);

  await repositories.company.saveLookup(company.id, {
    domain: isFound ? answeredDomain(output) : null,
    enrichedAt: new Date(),
    facts: isFound ? toFacts(output) : null,
    linkedinUrl: isFound ? companyPageUrl(output.linkedin_url) : null,
  });
}

export async function lookUpCompany(lead: LeadWithContext): Promise<void> {
  const company = await storedCompanyOf(lead);

  if (company === null || company.enrichedAt !== null) {
    return;
  }

  const { accessState } = await organizationPlanService.getPlanView(lead.organizationId);
  const claimKey = `engine:company:${company.id}`;

  if (accessState !== "normal" || !(await claimOnce(claimKey, time.FIVE_MINUTES))) {
    return;
  }

  try {
    const current = await repositories.company.findById(company.id);

    if (current !== null && current.enrichedAt === null) {
      await askAbout(current, lead.productId);
    }
  } finally {
    await releaseClaim(claimKey);
  }
}

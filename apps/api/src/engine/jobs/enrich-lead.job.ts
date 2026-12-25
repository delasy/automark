import { settledValue } from "@huglead/async-utils";
import { LeadStatus, type LeadWithContext, type Person, repositories } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { claimOnce, releaseClaim } from "../../lib/claims.js";
import { reportError } from "../../lib/error-reporting.js";
import { engineConstants } from "../constants.js";
import { enqueue } from "../enqueue.js";
import { lookUpCompany } from "../enrichment/company.js";
import { findEmployee } from "../enrichment/find-employee.js";
import { type FoundPerson, lookUpPerson, type PersonDetails } from "../enrichment/people.js";
import { competitorDomain } from "../fingerprint.js";
import { decidedLeadsOf, learnFrom } from "../grading/rejection-lessons.js";
import { weighLead } from "../grading/weigh-grades.js";
import type { EngineMessageOf } from "../messages.js";
import { isMissingKey, reportMissingKey } from "../missing-key.js";
import {
  canonicalProfileUrl,
  isCompanyKey,
  isPersonProfile,
  profileHash,
  removedProfilesOf,
  removePerson,
} from "../person.js";
import { usageRecorder } from "../usage.js";
import { VendorError } from "../vendor-error.js";

type LookupOutcome = "linked" | "paid_by_another_lead" | "removed";

const PAID_BY_ANOTHER_LEAD_DELAY_SECONDS = time.ONE_MINUTE / time.ONE_SECOND;

const NO_DETAILS: PersonDetails = {
  company: null,
  email: null,
  location: null,
  name: null,
  role: null,
};

async function deleteIfRemoved(profileUrl: string): Promise<boolean> {
  const removed = (await removedProfilesOf([profileUrl])).size > 0;

  if (removed) {
    await removePerson(profileUrl);
  }

  return removed;
}

async function skipOnVendorFailure<T>(leadId: string, run: () => Promise<T>): Promise<T | null> {
  try {
    return await run();
  } catch (err) {
    if (!(err instanceof VendorError)) {
      throw err;
    }

    if (isMissingKey(err)) {
      await reportMissingKey("CONTEXT_DEV_API_KEY");
      return null;
    }

    if (err.retryable && (await claimOnce(`engine:enrich-retry:${leadId}`, time.ONE_DAY))) {
      throw err;
    }

    reportError(err, { extra: { phase: "lead_enrich", leadId } });
    return null;
  }
}

function companyDomainOf({ topSignal }: LeadWithContext): string | null {
  return competitorDomain(topSignal?.companyDomain ?? "");
}

async function findProfile(lead: LeadWithContext): Promise<string | null> {
  const { person, personKey } = lead;

  if (person !== null) {
    return person.profileUrl;
  }

  if (isPersonProfile(personKey)) {
    return personKey;
  }

  const companyDomain = companyDomainOf(lead);
  return companyDomain !== null && isCompanyKey(personKey)
    ? findEmployee(lead, companyDomain)
    : null;
}

function isFresh(person: Person | null): person is Person {
  const enrichedAt = person?.enrichedAt?.getTime() ?? 0;
  return Date.now() - enrichedAt < engineConstants.personRefreshMs;
}

function areDetailsCurrent({ createdAt, enrichedAt }: Person): boolean {
  return Date.now() - (enrichedAt ?? createdAt).getTime() < engineConstants.personRefreshMs;
}

function authorOf({ topSignal }: LeadWithContext): PersonDetails {
  return {
    ...NO_DETAILS,
    company: topSignal?.companyName ?? null,
    name: topSignal?.authorName ?? null,
  };
}

async function linkTo({ id: leadId }: LeadWithContext, { id: personId }: Person): Promise<void> {
  await repositories.lead.updateIfStatus(leadId, [LeadStatus.new], { personId });
}

async function employerIdOf({
  company,
  companyDomain,
}: FoundPerson): Promise<string | null | undefined> {
  if (companyDomain !== null) {
    return (await repositories.company.findOrCreate({ domain: companyDomain })).id;
  }

  return company === null ? undefined : null;
}

async function refreshPerson(lead: LeadWithContext, profileUrl: string): Promise<LookupOutcome> {
  const stored = await repositories.person.findByProfileUrl(profileUrl);

  if (isFresh(stored)) {
    await linkTo(lead, stored);
    return "linked";
  }

  const found = await lookUpPerson(
    { companyDomain: companyDomainOf(lead), profileUrl },
    usageRecorder({ productId: lead.productId }),
  );

  if (found !== null && (await removedProfilesOf(found.profileUrls)).size > 0) {
    await removePerson(profileUrl);
    return "removed";
  }

  const employerId = found === null ? undefined : await employerIdOf(found);
  const current = await repositories.person.findByProfileUrl(profileUrl);
  const known = current ?? (found === null ? authorOf(lead) : NO_DETAILS);
  const person = await repositories.person.upsert(profileUrl, {
    company: employerId === undefined ? known.company : (found?.company ?? null),
    companyId: employerId,
    email: found?.email ?? known.email,
    enrichedAt: new Date(),
    location: found?.location ?? known.location,
    name: found?.name ?? known.name,
    role: found?.role ?? known.role,
  });

  await linkTo(lead, person);
  return "linked";
}

async function linkPerson(lead: LeadWithContext, profileUrl: string): Promise<LookupOutcome> {
  const stored = await repositories.person.findByProfileUrl(profileUrl);

  if (stored !== null && areDetailsCurrent(stored)) {
    await linkTo(lead, stored);
  }

  if (isFresh(stored)) {
    return "linked";
  }

  const claimKey = `engine:enrich:${profileHash(profileUrl)}`;

  if (!(await claimOnce(claimKey, time.FIVE_MINUTES))) {
    return "paid_by_another_lead";
  }

  try {
    return await refreshPerson(lead, profileUrl);
  } finally {
    await releaseClaim(claimKey);
  }
}

async function lookUpEmployer(leadId: string): Promise<void> {
  const lead = await repositories.lead.findById(leadId);

  if (lead === null) {
    return;
  }

  try {
    await lookUpCompany(lead);
  } catch (err) {
    if (!(err instanceof VendorError)) {
      throw err;
    }

    reportError(err, { extra: { phase: "lead_company", leadId } });
  }
}

async function weighWithDetails(leadId: string): Promise<void> {
  const lead = await repositories.lead.findById(leadId);
  const product = lead === null ? null : await repositories.product.findById(lead.productId);

  if (lead === null || product === null) {
    return;
  }

  const learned = await learnFrom(product, await decidedLeadsOf(product.id));

  if (learned.lessons.length > 0) {
    await weighLead(lead, learned);
  }
}

export async function enrichLeadJob({ leadId }: EngineMessageOf<"lead.enrich">): Promise<void> {
  const lead = await repositories.lead.findById(leadId);

  if (lead === null || lead.status !== LeadStatus.new) {
    return;
  }

  const knownUrl = lead.person?.profileUrl ?? canonicalProfileUrl(lead.personKey);

  if (knownUrl !== null && (await deleteIfRemoved(knownUrl))) {
    return;
  }

  const profileUrl = await skipOnVendorFailure(leadId, () => findProfile(lead));

  if (profileUrl !== null) {
    const [lookup] = await Promise.allSettled([
      skipOnVendorFailure(leadId, () => linkPerson(lead, profileUrl)),
    ]);
    const removed = await deleteIfRemoved(profileUrl);
    const outcome = settledValue(lookup);

    if (removed) {
      return;
    }

    if (outcome === "paid_by_another_lead") {
      await enqueue(
        { type: "lead.enrich", leadId },
        { delaySeconds: PAID_BY_ANOTHER_LEAD_DELAY_SECONDS },
      );
      return;
    }
  }

  await lookUpEmployer(leadId);
  await weighWithDetails(leadId);
  await enqueue({ type: "lead.draft", leadId });
}

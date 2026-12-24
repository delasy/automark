import { settledValue } from "@huglead/async-utils";
import { LeadStatus, type LeadWithContext, type Person, repositories } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { claimOnce, releaseClaim } from "../../lib/claims.js";
import { reportError } from "../../lib/error-reporting.js";
import { engineConstants } from "../constants.js";
import { enqueue } from "../enqueue.js";
import { findEmployee } from "../enrichment/find-employee.js";
import { lookUpPerson, type PersonDetails } from "../enrichment/people.js";
import { competitorDomain } from "../fingerprint.js";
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

type LookupOutcome = "linked" | "paid_by_another_lead";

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

function authorOf({ topSignal }: LeadWithContext): PersonDetails {
  return {
    ...NO_DETAILS,
    company: topSignal?.companyName ?? null,
    name: topSignal?.authorName ?? null,
  };
}

async function refreshPerson(lead: LeadWithContext, profileUrl: string): Promise<Person> {
  const stored = await repositories.person.findByProfileUrl(profileUrl);

  if (isFresh(stored)) {
    return stored;
  }

  const found = await lookUpPerson(
    { companyDomain: companyDomainOf(lead), profileUrl },
    usageRecorder({ productId: lead.productId }),
  );
  const known = stored ?? (found === null ? authorOf(lead) : NO_DETAILS);

  return repositories.person.upsert(profileUrl, {
    company: found?.company ?? known.company,
    email: found?.email ?? known.email,
    enrichedAt: new Date(),
    location: found?.location ?? known.location,
    name: found?.name ?? known.name,
    role: found?.role ?? known.role,
  });
}

async function findPerson(lead: LeadWithContext, profileUrl: string): Promise<Person | null> {
  const stored = await repositories.person.findByProfileUrl(profileUrl);

  if (isFresh(stored)) {
    return stored;
  }

  const claimKey = `engine:enrich:${profileHash(profileUrl)}`;

  if (!(await claimOnce(claimKey, time.FIVE_MINUTES))) {
    return null;
  }

  try {
    return await refreshPerson(lead, profileUrl);
  } finally {
    await releaseClaim(claimKey);
  }
}

async function linkPerson(lead: LeadWithContext, profileUrl: string): Promise<LookupOutcome> {
  const person = await findPerson(lead, profileUrl);

  if (person === null) {
    return "paid_by_another_lead";
  }

  await repositories.lead.updateIfStatus(lead.id, [LeadStatus.new], { personId: person.id });
  return "linked";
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

  await enqueue({ type: "lead.draft", leadId });
}

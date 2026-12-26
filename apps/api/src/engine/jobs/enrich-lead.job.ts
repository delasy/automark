import { settledValue } from "@huglead/async-utils";
import { LeadStatus, type LeadWithContext, type Person, repositories } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { claimOnce, readClaim, releaseClaim } from "../../lib/claims.js";
import { reportError } from "../../lib/error-reporting.js";
import { engineConstants } from "../constants.js";
import { enqueue } from "../enqueue.js";
import { COMPANY_CLAIM_MS, type CompanyLookup, lookUpCompany } from "../enrichment/company.js";
import { findEmployee } from "../enrichment/find-employee.js";
import { companyDomainOf, employerToAsk } from "../enrichment/lead-profile.js";
import { type FoundPerson, lookUpPerson, type PersonDetails } from "../enrichment/people.js";
import { decidedLeadsOf, learnFrom } from "../grading/rejection-lessons.js";
import { weighLead } from "../grading/weigh-grades.js";
import type { EngineMessageOf } from "../messages.js";
import { isMissingKey, reportMissingKey } from "../missing-key.js";
import {
  canonicalProfileUrl,
  isPersonProfile,
  profileHash,
  removedProfilesOf,
  removePerson,
} from "../person.js";
import { previewConstants } from "../preview/constants.js";
import { enqueuePreviewLeads } from "../preview/resume-paid-work.js";
import {
  BudgetRefusedError,
  currentUnpaidRun,
  reportBudgetRefusal,
} from "../preview/unpaid-run.js";
import { hideMismatch } from "../targeting/hidden-leads.js";
import { hasTargets } from "../targeting/targets.js";
import { usageRecorder } from "../usage.js";
import { VendorError } from "../vendor-error.js";

const ASKING = "asking";

type LookupOutcome = "linked" | "paid_by_another_lead" | "removed";

const PAID_BY_ANOTHER_LEAD_DELAY_SECONDS = time.ONE_MINUTE / time.ONE_SECOND;
const MAX_COMPANY_WAITS = COMPANY_CLAIM_MS / time.ONE_MINUTE + 1;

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

async function findEmployeeOnce(
  lead: LeadWithContext,
  companyDomain: string,
): Promise<string | null> {
  if (currentUnpaidRun() === undefined) {
    return findEmployee(lead, companyDomain);
  }

  const claimKey = `engine:preview-employee:${lead.id}`;

  if (!(await claimOnce(claimKey, previewConstants.windowMs, ASKING))) {
    const found = await readClaim(claimKey);
    return found === ASKING ? null : found;
  }

  let profileUrl: string | null;

  try {
    profileUrl = await findEmployee(lead, companyDomain);
  } catch (err) {
    await releaseClaim(claimKey);
    throw err;
  }

  if (profileUrl !== null) {
    await releaseClaim(claimKey);
    await claimOnce(claimKey, previewConstants.windowMs, profileUrl);
  }

  return profileUrl;
}

async function findProfile(
  lead: LeadWithContext,
  { isRepeat = false }: EngineMessageOf<"lead.enrich">,
): Promise<string | null> {
  const { person, personKey } = lead;

  if (person !== null) {
    return person.profileUrl;
  }

  if (isPersonProfile(personKey)) {
    return personKey;
  }

  const companyDomain = isRepeat ? null : employerToAsk(lead);
  return companyDomain === null ? null : findEmployeeOnce(lead, companyDomain);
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

async function lookUpEmployer(leadId: string): Promise<CompanyLookup> {
  const lead = await repositories.lead.findById(leadId);

  if (lead === null) {
    return "settled";
  }

  try {
    return await lookUpCompany(lead);
  } catch (err) {
    if (err instanceof BudgetRefusedError && ["ended", "over_limit"].includes(err.reason)) {
      await reportBudgetRefusal(err);
      return "settled";
    }

    if (!(err instanceof VendorError)) {
      throw err;
    }

    reportError(err, { extra: { phase: "lead_company", leadId } });
    return "settled";
  }
}

async function mustWaitFor(
  lookup: CompanyLookup,
  { productId }: LeadWithContext,
): Promise<boolean> {
  if (lookup !== "asked_by_another_lead") {
    return lookup === "named_by_another_lead";
  }

  const product = await repositories.product.findById(productId);
  return product !== null && hasTargets(product);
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

export async function enrichLeadJob(message: EngineMessageOf<"lead.enrich">): Promise<void> {
  const { companyWaits = 0, leadId } = message;
  const lead = await repositories.lead.findById(leadId);

  if (lead?.status === LeadStatus.hidden && currentUnpaidRun() !== undefined) {
    await enqueuePreviewLeads(lead.productId);
  }

  if (lead?.status !== LeadStatus.new) {
    return;
  }

  const knownUrl = lead.person?.profileUrl ?? canonicalProfileUrl(lead.personKey);

  if (knownUrl !== null && (await deleteIfRemoved(knownUrl))) {
    return;
  }

  const profileUrl = await skipOnVendorFailure(leadId, () => findProfile(lead, message));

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
      await enqueue(message, { delaySeconds: PAID_BY_ANOTHER_LEAD_DELAY_SECONDS });
      return;
    }
  }

  const lookup = await lookUpEmployer(leadId);

  if (companyWaits < MAX_COMPANY_WAITS && (await mustWaitFor(lookup, lead))) {
    await enqueue(
      { ...message, companyWaits: companyWaits + 1 },
      {
        delaySeconds:
          currentUnpaidRun() === undefined
            ? PAID_BY_ANOTHER_LEAD_DELAY_SECONDS
            : previewConstants.busyRetrySeconds,
      },
    );
    return;
  }

  await weighWithDetails(leadId);

  if (!(await hideMismatch(leadId))) {
    await enqueue({ type: "lead.draft", leadId });
  } else if (currentUnpaidRun() !== undefined) {
    await enqueuePreviewLeads(lead.productId);
  }
}

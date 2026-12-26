import {
  type Company,
  type LeadWithContext,
  repositories,
  type SignalGradeWithSignal,
} from "@huglead/db";
import type { NewLead } from "@huglead/emails";
import { routes, time } from "@huglead/shared/constants";
import { env } from "../../env.js";
import { claimOnce, releaseClaim } from "../../lib/claims.js";
import { emailService } from "../../services/email.service.js";
import { engineConstants } from "../constants.js";
import { digestUnsubscribeUrl, isDigestOff } from "../digest-opt-out.js";
import { digestWindow } from "../digest.js";
import { companiesOf } from "../enrichment/company.js";
import { leadTitleOf } from "../lead-facts.js";
import type { EngineMessageOf } from "../messages.js";
import { reportMissingKey } from "../missing-key.js";
import { reportFailure } from "../report-failure.js";
import { sourceNames } from "../source-names.js";
import { cleanUntrustedText } from "../untrusted-text.js";

const NAME_MAX_LENGTH = 80;

function nameOf(lead: LeadWithContext, company: Company | undefined): string {
  const name = leadTitleOf(lead, company);
  return name.length > NAME_MAX_LENGTH ? `${cleanUntrustedText(name, NAME_MAX_LENGTH - 1)}…` : name;
}

function whyNowOf(
  { id, topSignalId }: LeadWithContext,
  grades: readonly SignalGradeWithSignal[],
): string | null {
  const ofLead = grades.filter(({ leadId }) => leadId === id);
  const best = ofLead.find(({ signalId }) => signalId === topSignalId) ?? ofLead[0];

  return best?.whyNow ?? null;
}

function toNewLead(
  lead: LeadWithContext,
  grades: readonly SignalGradeWithSignal[],
  company: Company | undefined,
): NewLead {
  const source = sourceNames[lead.topSignal?.source ?? "web"];

  return {
    name: nameOf(lead, company),
    source,
    url: lead.topSignal?.url ?? null,
    whyNow: whyNowOf(lead, grades),
  };
}

export async function sendDigestJob({
  organizationId,
}: EngineMessageOf<"digest.send">): Promise<void> {
  const { day, ...window } = digestWindow(new Date());
  const { count, leads } = await repositories.lead.listTopOfPayingOrganization({
    ...window,
    limit: engineConstants.digestLeadCount,
    organizationId,
  });

  if (leads.length === 0) {
    return;
  }

  const [organization, owner] = await Promise.all([
    repositories.organization.findById(organizationId),
    repositories.organizationMember.findOwnerWithUser(organizationId),
  ]);

  if (organization === null || owner === null || (await isDigestOff(owner.userId))) {
    return;
  }

  const unsubscribeUrl = digestUnsubscribeUrl(owner.userId);

  if (unsubscribeUrl === null) {
    await reportMissingKey("WEBHOOK_SECRET");
    return;
  }

  const [grades, companies] = await Promise.all([
    repositories.signalGrade.listByLeadIds(leads.map(({ id }) => id)),
    companiesOf(leads),
  ]);
  const claimKey = `engine:digest:${organizationId}:${day}`;

  if (!(await claimOnce(claimKey, time.ONE_DAY))) {
    return;
  }

  try {
    await emailService.sendNewLeads({
      count,
      idempotencyKey: claimKey,
      leads: leads.map((lead) => toNewLead(lead, grades, companies.get(lead.id))),
      leadsUrl: `${env.APP_URL}${routes.organizationHome(organization.slug)}`,
      organizationName: organization.name,
      toEmail: owner.user.email,
      unsubscribeUrl,
    });
  } catch (err) {
    await reportFailure("engine_digest_release", () => releaseClaim(claimKey));
    throw err;
  }
}

import { type LeadWithContext, repositories, type SignalGradeWithSignal } from "@huglead/db";
import type { NewLead } from "@huglead/emails";
import { time } from "@huglead/shared/constants";
import { claimOnce, releaseClaim } from "../../lib/claims.js";
import { emailService } from "../../services/email.service.js";
import { engineConstants } from "../constants.js";
import { digestUnsubscribeUrl, isDigestOff } from "../digest-opt-out.js";
import { digestWindow } from "../digest.js";
import type { EngineMessageOf } from "../messages.js";
import { reportMissingKey } from "../missing-key.js";
import { reportFailure } from "../report-failure.js";
import { sourceNames } from "../source-names.js";
import { cleanUntrustedText } from "../untrusted-text.js";

const NAME_MAX_LENGTH = 80;

function nameOf({ person, topSignal }: LeadWithContext, source: string): string {
  const name =
    person?.name ??
    topSignal?.authorName ??
    topSignal?.authorHandle ??
    topSignal?.companyName ??
    `Someone on ${source}`;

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

function toNewLead(lead: LeadWithContext, grades: readonly SignalGradeWithSignal[]): NewLead {
  const source = sourceNames[lead.topSignal?.source ?? "web"];

  return {
    name: nameOf(lead, source),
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
  const owner =
    leads.length === 0
      ? null
      : await repositories.organizationMember.findOwnerWithUser(organizationId);

  if (owner === null || (await isDigestOff(owner.userId))) {
    return;
  }

  const unsubscribeUrl = digestUnsubscribeUrl(owner.userId);

  if (unsubscribeUrl === null) {
    await reportMissingKey("WEBHOOK_SECRET");
    return;
  }

  const grades = await repositories.signalGrade.listByLeadIds(leads.map(({ id }) => id));
  const claimKey = `engine:digest:${organizationId}:${day}`;

  if (!(await claimOnce(claimKey, time.ONE_DAY))) {
    return;
  }

  try {
    await emailService.sendNewLeads({
      count,
      idempotencyKey: claimKey,
      leads: leads.map((lead) => toNewLead(lead, grades)),
      toEmail: owner.user.email,
      unsubscribeUrl,
    });
  } catch (err) {
    await reportFailure("engine_digest_release", () => releaseClaim(claimKey));
    throw err;
  }
}

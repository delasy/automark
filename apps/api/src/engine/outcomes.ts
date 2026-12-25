import {
  type Lead,
  type LeadEvent,
  type LeadEventType,
  type LeadStatus,
  type MessageChannel,
  repositories,
} from "@huglead/db";

const UPDATE_TRIES = 3;

const APPLIES_FROM = {
  contacted: ["new", "ready", "rejected"],
  replied: ["new", "ready", "rejected", "contacted"],
  meeting: ["new", "ready", "rejected", "contacted", "replied"],
  won: ["new", "ready", "rejected", "contacted", "replied", "meeting"],
  rejected: ["new", "ready", "contacted", "replied", "meeting", "won"],
} as const satisfies Partial<Record<LeadStatus, readonly LeadStatus[]>>;
const FORWARD_STEPS: readonly LeadEventType[] = ["contacted", "replied", "meeting", "won"];

export interface Outcome {
  channel: MessageChannel | undefined;
  leadId: string;
  note: string | undefined;
  outcome: keyof typeof APPLIES_FROM;
  sentText: string | undefined;
}

export interface RecordedOutcome {
  lacksReason: boolean;
  leadId: string;
  result: "already_recorded" | "not_found" | "recorded";
  status?: LeadStatus;
}

function givenSent(lead: Lead, { channel, sentText }: Outcome) {
  return {
    ...(lead.sentChannel === null && channel !== undefined && { sentChannel: channel }),
    ...(lead.sentText === null && sentText !== undefined && { sentText }),
  };
}

function contactedWith(lead: Lead, { channel, sentText }: Outcome) {
  const sentChannel = lead.sentChannel ?? channel ?? lead.channel;
  const ourText = sentChannel === null ? undefined : lead.messages[sentChannel]?.text;

  return { sentChannel, sentText: lead.sentText ?? sentText ?? ourText };
}

function wasTakenBack(events: readonly LeadEvent[], later: readonly LeadEventType[]): boolean {
  const rejectedAt = events.findLastIndex(({ type }) => type === "rejected");
  return rejectedAt !== -1 && events.slice(rejectedAt + 1).some(({ type }) => later.includes(type));
}

async function isNews(
  lead: Lead,
  outcome: Outcome["outcome"],
  later: readonly LeadEventType[],
): Promise<boolean> {
  const statuses: readonly LeadStatus[] = APPLIES_FROM[outcome];

  if (outcome === "rejected") {
    return (
      statuses.includes(lead.status) &&
      (later.length === 0 ||
        !wasTakenBack(await repositories.leadEvent.listByLeadId(lead.id), later))
    );
  }

  if (lead.status !== "rejected") {
    return statuses.includes(lead.status);
  }

  const events = await repositories.leadEvent.listByLeadId(lead.id);
  const sameOrFurther = FORWARD_STEPS.slice(FORWARD_STEPS.indexOf(outcome));

  return !events.some(({ type }) => sameOrFurther.includes(type));
}

async function fillMissing(lead: Lead, entry: Outcome): Promise<RecordedOutcome | null> {
  const isRejection = lead.status === "rejected" && entry.outcome === "rejected";
  const reason = isRejection ? entry.note : undefined;
  const missing = {
    ...givenSent(lead, entry),
    ...(lead.rejectionReason === null && reason !== undefined && { rejectionReason: reason }),
  };

  if (
    Object.keys(missing).length > 0 &&
    !(await repositories.lead.updateIfOutcomeUnchanged(lead, missing))
  ) {
    return null;
  }

  return {
    lacksReason: lead.status === "rejected" && (lead.rejectionReason ?? reason) === undefined,
    leadId: lead.id,
    result: "already_recorded",
    status: lead.status,
  };
}

export async function recordOutcome(
  organizationId: string,
  entry: Outcome,
  later: readonly LeadEventType[] = [],
): Promise<RecordedOutcome> {
  const { leadId, note, outcome } = entry;

  for (let attempt = 0; attempt < UPDATE_TRIES; attempt += 1) {
    const lead = await repositories.lead.findByIdAndOrganizationId(leadId, organizationId);

    if (lead === null) {
      return { lacksReason: false, leadId, result: "not_found" };
    }

    if (!(await isNews(lead, outcome, later))) {
      const filled = await fillMissing(lead, entry);

      if (filled !== null) {
        return filled;
      }

      continue;
    }

    const moved = await repositories.lead.updateIfOutcomeUnchanged(lead, {
      status: outcome,
      ...(outcome === "rejected"
        ? { rejectionReason: note ?? null, ...givenSent(lead, entry) }
        : { rejectionReason: null, ...contactedWith(lead, entry) }),
    });

    if (moved) {
      await repositories.leadEvent.append({ organizationId, leadId, type: outcome, note });

      return {
        lacksReason: outcome === "rejected" && note === undefined,
        leadId,
        result: "recorded",
        status: outcome,
      };
    }
  }

  throw new Error(`Lead ${leadId} kept changing`);
}

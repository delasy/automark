import {
  type LeadEvent,
  type LeadEventType,
  type LeadStatus,
  type LeadWithContext,
  type MessageChannel,
  type RejectionCode,
  repositories,
} from "@huglead/db";
import { ownTemplateOf } from "./drafting/own-template.js";
import { enqueue } from "./enqueue.js";
import { isUsed, type MessagesInUse, messagesInUseOf } from "./lead-messages.js";

const UPDATE_TRIES = 3;
const AFTER_UPDATE = { delaySeconds: 10 };

const APPLIES_FROM = {
  contacted: ["new", "hidden", "ready", "rejected"],
  replied: ["new", "hidden", "ready", "rejected", "contacted"],
  meeting: ["new", "hidden", "ready", "rejected", "contacted", "replied"],
  won: ["new", "hidden", "ready", "rejected", "contacted", "replied", "meeting"],
  rejected: ["new", "hidden", "ready", "contacted", "replied", "meeting", "won"],
} as const satisfies Partial<Record<LeadStatus, readonly LeadStatus[]>>;
const FORWARD_STEPS: readonly LeadEventType[] = ["contacted", "replied", "meeting", "won"];

export interface Outcome {
  channel?: MessageChannel;
  leadId: string;
  note?: string;
  outcome: keyof typeof APPLIES_FROM;
  rejectionCode?: RejectionCode;
  sentText?: string;
}

type StatusEvent = LeadEvent & { type: Extract<LeadEventType, LeadStatus> };
type UndoableOutcome = Extract<LeadStatus, "contacted" | "rejected">;

export interface RecordedOutcome {
  lacksReason: boolean;
  leadId: string;
  result: "already_recorded" | "not_found" | "recorded";
  status?: LeadStatus;
}

type Lead = LeadWithContext;

function givenSent(lead: Lead, { channel, sentText }: Outcome) {
  return {
    ...(lead.sentChannel === null && channel !== undefined && { sentChannel: channel }),
    ...(lead.sentText === null && sentText !== undefined && { sentText }),
  };
}

async function messagesOf(lead: Lead): Promise<MessagesInUse | undefined> {
  const product = await repositories.product.findById(lead.productId);
  return (await messagesInUseOf([lead], product)).get(lead.id);
}

async function contactedWith(lead: Lead, { channel, sentText }: Outcome) {
  const known = lead.sentText ?? sentText;
  const given = lead.sentChannel ?? channel ?? null;

  if (isUsed(lead) || (known !== undefined && given !== null)) {
    return { sentChannel: given, sentText: known };
  }

  const inUse = await messagesOf(lead);
  const sentChannel = given ?? inUse?.bestChannel ?? null;
  const ourText = inUse?.messages.find((message) => message.channel === sentChannel)?.text;

  return { sentChannel, sentText: known ?? ourText };
}

async function isWritten(lead: Lead): Promise<boolean> {
  return (
    Object.keys(lead.messages).length > 0 ||
    (await ownTemplateOf(await repositories.product.findById(lead.productId))) !== null
  );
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
  const { note, rejectionCode }: Partial<Outcome> = isRejection ? entry : {};
  const missing = {
    ...givenSent(lead, entry),
    ...(lead.rejectionReason === null && note !== undefined && { rejectionReason: note }),
    ...(lead.rejectionCode === null && rejectionCode !== undefined && { rejectionCode }),
  };

  if (
    Object.keys(missing).length > 0 &&
    !(await repositories.lead.updateIfOutcomeUnchanged(lead, missing))
  ) {
    return null;
  }

  return {
    lacksReason:
      lead.status === "rejected" &&
      (lead.rejectionReason ?? lead.rejectionCode ?? note ?? rejectionCode) === undefined,
    leadId: lead.id,
    result: "already_recorded",
    status: lead.status,
  };
}

async function learnAgain(leadId: string): Promise<void> {
  await enqueue({ type: "rejection.changed", leadId }, AFTER_UPDATE);
}

async function learnAgainIfRejected({ id, status }: Lead): Promise<void> {
  if (status === "rejected") {
    await learnAgain(id);
  }
}

export async function recordOutcome(
  organizationId: string,
  entry: Outcome,
  later: readonly LeadEventType[] = [],
): Promise<RecordedOutcome> {
  const { leadId, note, outcome, rejectionCode } = entry;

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

    await learnAgainIfRejected(lead);
    const moved = await repositories.lead.updateIfOutcomeUnchanged(lead, {
      status: outcome,
      ...(outcome === "rejected"
        ? {
            rejectionCode: rejectionCode ?? null,
            rejectionReason: note ?? null,
            ...givenSent(lead, entry),
          }
        : {
            rejectionCode: null,
            rejectionReason: null,
            ...(await contactedWith(lead, entry)),
          }),
    });

    if (moved) {
      await repositories.leadEvent.append({ organizationId, leadId, type: outcome, note });

      return {
        lacksReason: outcome === "rejected" && (note ?? rejectionCode) === undefined,
        leadId,
        result: "recorded",
        status: outcome,
      };
    }
  }

  throw new Error(`Lead ${leadId} kept changing`);
}

export async function rejectLead(
  organizationId: string,
  leadId: string,
  rejectionCode: RejectionCode | null,
): Promise<void> {
  const { result } = await recordOutcome(organizationId, {
    leadId,
    outcome: "rejected",
    ...(rejectionCode !== null && { rejectionCode }),
  });

  if (result === "already_recorded") {
    await learnAgain(leadId);
    await repositories.lead.updateIfStatus(leadId, ["rejected"], { rejectionCode });
  }
}

function isStatusEvent(event: LeadEvent): event is StatusEvent {
  return event.type !== "created" && event.type !== "note";
}

async function continueWork(leadId: string, status: LeadStatus, isRepeat: boolean): Promise<void> {
  if (status === "new") {
    await enqueue({ type: "lead.enrich", leadId, ...(isRepeat && { isRepeat }) }, AFTER_UPDATE);
  } else if (status === "ready") {
    await enqueue({ type: "lead.draft", leadId }, AFTER_UPDATE);
  }
}

function latestOf(
  steps: readonly StatusEvent[],
  outcome: UndoableOutcome,
): StatusEvent | undefined {
  const latestAt = steps.at(-1)?.createdAt.getTime();
  return steps.findLast(
    ({ createdAt, type }) => type === outcome && createdAt.getTime() === latestAt,
  );
}

async function statusBefore(lead: Lead, before: StatusEvent | undefined): Promise<LeadStatus> {
  if (before === undefined) {
    return Object.keys(lead.messages).length === 0 ? "new" : "ready";
  }

  return before.type === "ready" && !(await isWritten(lead)) ? "new" : before.type;
}

interface UndoOptions {
  continuesWork?: boolean;
}

export async function undoOutcome(
  organizationId: string,
  leadId: string,
  outcome: UndoableOutcome,
  { continuesWork = true }: UndoOptions = {},
): Promise<void> {
  for (let attempt = 0; attempt < UPDATE_TRIES; attempt += 1) {
    const lead = await repositories.lead.findByIdAndOrganizationId(leadId, organizationId);

    if (lead?.status !== outcome) {
      return;
    }

    const steps = (await repositories.leadEvent.listByLeadId(leadId)).filter(isStatusEvent);
    const recorded = latestOf(steps, outcome);
    const remaining = steps.filter((step) => step !== recorded);
    const before = remaining.at(-1);
    const wasSent = remaining.some(({ type }) => FORWARD_STEPS.includes(type));
    const status = await statusBefore(lead, before);

    if (recorded !== undefined) {
      await repositories.leadEvent.deleteById(recorded.id);
    }

    await learnAgainIfRejected(lead);

    if (continuesWork) {
      await continueWork(leadId, status, before?.type === "ready");
    }

    const undone = await repositories.lead.updateIfOutcomeUnchanged(lead, {
      status,
      rejectionCode: null,
      rejectionReason: status === "rejected" ? (before?.note ?? null) : null,
      ...(!wasSent && { sentChannel: null, sentText: null }),
    });

    if (undone) {
      return;
    }
  }

  throw new Error(`Lead ${leadId} kept changing`);
}

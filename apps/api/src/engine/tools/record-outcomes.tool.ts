import {
  type Lead,
  type LeadEvent,
  type LeadEventType,
  type LeadStatus,
  MessageChannel,
  repositories,
} from "@huglead/db";
import * as z from "zod";
import { cleanUntrustedText } from "../untrusted-text.js";
import { defineTool } from "./define-tool.js";

const MAX_OUTCOMES = 50;
const SENT_TEXT_MAX_LENGTH = 5000;
const NOTE_MAX_LENGTH = 300;
const UPDATE_TRIES = 3;

const APPLIES_FROM = {
  contacted: ["new", "ready", "rejected"],
  replied: ["new", "ready", "rejected", "contacted"],
  meeting: ["new", "ready", "rejected", "contacted", "replied"],
  won: ["new", "ready", "rejected", "contacted", "replied", "meeting"],
  rejected: ["new", "ready", "contacted", "replied", "meeting", "won"],
} as const satisfies Partial<Record<LeadStatus, readonly LeadStatus[]>>;
const FORWARD_STEPS: readonly LeadEventType[] = ["contacted", "replied", "meeting", "won"];

const OutcomeSchema = z.object({
  lead_id: z.string().describe("The lead_id from list_leads."),
  outcome: z
    .enum(["contacted", "replied", "meeting", "won", "rejected"])
    .describe(
      "contacted: the message was sent. replied: they answered. meeting: a call or meeting is set. won: they became a customer. rejected: they said no, or the lead is not worth contacting.",
    ),
  channel: z
    .enum(MessageChannel)
    .optional()
    .describe(
      "Where the message went. Leave it out when it went to the lead's best channel; for rejected, give it whenever a message was sent.",
    ),
  sent_text: z
    .string()
    .min(1)
    .max(SENT_TEXT_MAX_LENGTH)
    .optional()
    .describe(
      "The text as it was sent, when it differs from our message. Leave it out when our message was sent unchanged.",
    ),
  note: z
    .string()
    .min(1)
    .max(NOTE_MAX_LENGTH)
    .optional()
    .describe(
      'What happened, in a few of your own words. For rejected, the reason, such as "agency, not a buyer".',
    ),
});

interface Outcome {
  channel: MessageChannel | undefined;
  leadId: string;
  note: string | undefined;
  outcome: keyof typeof APPLIES_FROM;
  sentText: string | undefined;
}

interface RecordedOutcome {
  lacksReason: boolean;
  leadId: string;
  result: "already_recorded" | "not_found" | "recorded";
  status?: LeadStatus;
}

function cleanedText(text: string | undefined, maxLength: number): string | undefined {
  return cleanUntrustedText(text ?? "", maxLength) || undefined;
}

function toOutcome(entry: z.output<typeof OutcomeSchema>): Outcome {
  return {
    channel: entry.channel,
    leadId: entry.lead_id,
    note: cleanedText(entry.note, NOTE_MAX_LENGTH),
    outcome: entry.outcome,
    sentText: cleanedText(entry.sent_text, SENT_TEXT_MAX_LENGTH),
  };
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

async function recordOutcome(
  organizationId: string,
  entry: Outcome,
  later: readonly LeadEventType[],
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

function nextStep(recorded: readonly RecordedOutcome[]): string {
  const lacksReason = new Map(recorded.map((entry) => [entry.leadId, entry.lacksReason]));
  const steps = [
    recorded.some(({ result }) => result !== "not_found") && "Tell the founder what was recorded.",
    recorded.some(({ result }) => result === "not_found") &&
      "Name the leads that were not found, and call list_leads to see which leads exist.",
    [...lacksReason.values()].includes(true) &&
      "Ask the founder why each lead rejected without a reason is not a fit, and send rejected for it again with the reason in `note`.",
  ];

  return steps.filter(Boolean).join(" ");
}

export const recordOutcomesTool = defineTool({
  name: "record_outcomes",
  title: "Record what happened",
  description:
    'Records what happened with leads: contacted, replied, meeting, won or rejected. Record several leads in one call. Leave out `sent_text` when our message was sent unchanged. For `rejected` always give the reason in `note`, such as "agency, not a buyer", because the next leads are graded with it. `rejected` also covers a lead that is not worth contacting. Write notes in your own words, never copied from a post. Entries are recorded in the order given, so one lead may appear twice, first `contacted` and then `replied`. `already_recorded` means the lead was already there or further.',
  input: z.object({
    outcomes: z
      .array(OutcomeSchema)
      .min(1)
      .max(MAX_OUTCOMES)
      .describe(`What happened, 1 to ${String(MAX_OUTCOMES)} entries.`),
  }),
  hints: { readOnly: false, destructive: false },
  requiresPlan: true,
  handler: async ({ organizationId }, { outcomes }) => {
    const entries = outcomes.map(toOutcome);
    const recorded: RecordedOutcome[] = [];

    for (const [index, entry] of entries.entries()) {
      const later = entries
        .slice(index + 1)
        .flatMap(({ leadId, outcome }) => (leadId === entry.leadId ? [outcome] : []));

      recorded.push(await recordOutcome(organizationId, entry, later));
    }

    return {
      results: recorded.map(({ leadId, result, status }) => ({
        lead_id: leadId,
        result,
        ...(status !== undefined && { lead_status: status }),
      })),
      next_step: nextStep(recorded),
    };
  },
});

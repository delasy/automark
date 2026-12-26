import { MessageChannel, RejectionCode } from "@huglead/db";
import { productLimits } from "@huglead/shared/constants";
import * as z from "zod";
import { type Outcome, type RecordedOutcome, recordOutcome } from "../outcomes.js";
import { cleanUntrustedText } from "../untrusted-text.js";
import { defineTool } from "./define-tool.js";

const MAX_OUTCOMES = 50;
const SENT_TEXT_MAX_LENGTH = productLimits.sentText.MAX_LENGTH;
const NOTE_MAX_LENGTH = 300;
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
  reason: z
    .enum(RejectionCode)
    .optional()
    .describe(
      "For rejected only, when one fits. wrong_role: not the right role. wrong_industry: the wrong industry. wrong_location: not a good location.",
    ),
});

function cleanedText(text: string | undefined, maxLength: number): string | undefined {
  return cleanUntrustedText(text ?? "", maxLength) || undefined;
}

function toOutcome(entry: z.output<typeof OutcomeSchema>): Outcome {
  return {
    channel: entry.channel,
    leadId: entry.lead_id,
    note: cleanedText(entry.note, NOTE_MAX_LENGTH),
    outcome: entry.outcome,
    rejectionCode: entry.reason,
    sentText: cleanedText(entry.sent_text, SENT_TEXT_MAX_LENGTH),
  };
}

function nextStep(recorded: readonly RecordedOutcome[]): string {
  const lacksReason = new Map(recorded.map((entry) => [entry.leadId, entry.lacksReason]));
  const steps = [
    recorded.some(({ result }) => result !== "not_found") && "Tell the founder what was recorded.",
    recorded.some(({ result }) => result === "not_found") &&
      "Name the leads that were not found, and call list_leads to see which leads exist.",
    [...lacksReason.values()].includes(true) &&
      "Ask the founder why each lead rejected without a reason is not a fit, and send rejected for it again with `reason` or the reason in `note`.",
  ];

  return steps.filter(Boolean).join(" ");
}

export const recordOutcomesTool = defineTool({
  action: "decideLeads",
  name: "record_outcomes",
  title: "Record what happened",
  description:
    'Records what happened with leads: contacted, replied, meeting, won or rejected. Record several leads in one call. Leave out `sent_text` when our message was sent unchanged. For `rejected` always say why, with `reason` when one fits and in `note`, such as "agency, not a buyer", because the next leads are graded with it. `rejected` also covers a lead that is not worth contacting. Write notes in your own words, never copied from a post. Entries are recorded in the order given, so one lead may appear twice, first `contacted` and then `replied`. `already_recorded` means the lead was already there or further.',
  input: z.object({
    outcomes: z
      .array(OutcomeSchema)
      .min(1)
      .max(MAX_OUTCOMES)
      .describe(`What happened, 1 to ${String(MAX_OUTCOMES)} entries.`),
  }),
  hints: { readOnly: false, destructive: false },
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

import { type LeadStatus, type MessageChannel, repositories } from "@huglead/db";
import * as z from "zod";
import { engineConstants } from "../constants.js";
import { messagesInUseOf } from "../lead-messages.js";
import { defineTool, ToolError } from "./define-tool.js";
import {
  describeLead,
  describeMessages,
  describeSignal,
  describeTemplateIssue,
  LEAD_FIELDS_NOTE,
  LEADS_IN_PREPARATION,
} from "./lead-answer.js";

const MAX_SIGNALS = 5;
const HIDDEN_LEAD =
  "Tell the founder that this person works at their own company or does not match who they look for, so Huglead writes no message. The lead comes back when what the founder looks for or excludes changes and it fits.";

function nextStep(status: LeadStatus, bestChannel: MessageChannel | undefined): string {
  switch (status) {
    case "new":
      return "Tell the founder that the message is still being written, and call get_lead again in a minute. When it takes longer, Huglead keeps trying by itself, so check back later.";
    case "ready":
      return bestChannel === undefined
        ? "Write the message yourself: short, about what this person said, and with no link. Follow the product's template from get_templates when it is in use, and say in a public reply that names the product that it is the founder's own. Show it to the founder before sending."
        : `Show the founder the lead and its first message, and call get_playbook with the topic ${bestChannel} for how to send it.`;
    case "contacted":
    case "replied":
    case "meeting":
      return "Ask the founder what has happened with this lead since, and record it with record_outcomes.";
    case "won":
    case "rejected":
      return "There is nothing left to do for this lead.";
    case "hidden":
      return HIDDEN_LEAD;
  }
}

export const getLeadTool = defineTool({
  action: "readLeads",
  name: "get_lead",
  title: "Get one lead",
  description: `Gives everything known about one lead: who it is, every post, reaction or follow that counts for it, the message for each channel with the best one first, what was sent, and its history. Call it when the founder wants to know more about a lead from list_leads or to use another channel. ${LEAD_FIELDS_NOTE}`,
  input: z.object({ lead_id: z.string().describe("The lead_id from list_leads.") }),
  hints: { readOnly: true, destructive: false },
  handler: async ({ organizationId }, { lead_id: leadId }) => {
    const [lead, product, templates] = await Promise.all([
      repositories.lead.findByIdAndOrganizationId(leadId, organizationId),
      repositories.product.findByOrganizationId(organizationId),
      repositories.messageTemplate.listByOrganizationId(organizationId),
    ]);

    if (lead === null || product === null) {
      throw new ToolError(
        "not_found",
        "There is no lead with this lead_id. Call list_leads to see which leads exist.",
      );
    }

    const [grades, events] = await Promise.all([
      repositories.signalGrade.listByLeadIds([lead.id]),
      repositories.leadEvent.listByLeadId(lead.id),
    ]);
    const { person, ...summary } = describeLead(lead, grades);
    const inUseOf = await messagesInUseOf([lead], product);
    const { bestChannel, issue: templateIssue, messages: inUse } = inUseOf(lead);
    const messages = describeMessages(lead, inUse, templates);
    const issue = lead.status === "ready" && messages.length === 0 ? templateIssue : null;

    return {
      ...(lead.status === "new" ? LEADS_IN_PREPARATION : { status: "found" }),
      ...summary,
      product_name: product.name,
      person: person === null ? null : { ...person, email: lead.person?.email ?? null },
      signals: grades.slice(0, MAX_SIGNALS).map((grade) => ({
        ...describeSignal(grade.signal, grade, engineConstants.signalTextMaxLength),
        score: grade.score,
        why_now: grade.whyNow,
      })),
      messages,
      best_channel: bestChannel,
      why_channel: bestChannel === lead.channel ? lead.channelReason : null,
      sent:
        lead.sentChannel === null && lead.sentText === null
          ? null
          : { channel: lead.sentChannel, text: lead.sentText },
      history: events.map(({ createdAt, note, type }) => ({
        event: type,
        at: createdAt.toISOString(),
        note,
      })),
      next_step: issue ? describeTemplateIssue(issue) : nextStep(lead.status, messages[0]?.channel),
    };
  },
});

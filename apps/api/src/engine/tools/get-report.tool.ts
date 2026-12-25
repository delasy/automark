import {
  type LeadOutcomeCounts,
  repositories,
  type SentMessage,
  type SignalQuery,
} from "@huglead/db";
import { time } from "@huglead/shared/constants";
import * as z from "zod";
import { productIdSchema, productOf } from "../profile/organization-product.js";
import { cleanUntrustedText } from "../untrusted-text.js";
import { defineTool } from "./define-tool.js";

const MAX_SEARCHES = 20;
const MAX_MESSAGES = 5;
const MESSAGE_MAX_LENGTH = 500;
const CONTACTED_TO_COMPARE = 10;
const UNKNOWN_CHANNEL = "unknown";

function withReplyRate<T extends Pick<LeadOutcomeCounts, "contacted" | "replied">>(counts: T) {
  const { contacted, replied } = counts;

  return {
    ...counts,
    reply_rate: contacted === 0 ? null : Math.round((100 * replied) / contacted),
  };
}

function searchName(spec: SignalQuery["spec"]): string {
  switch (spec.type) {
    case "phrase":
      return spec.phrase;
    case "competitor":
      return `people engaging with ${spec.domain}`;
    case "followers":
      return `new X followers of ${spec.domain}`;
    case "own_posts":
      return "people engaging with your own LinkedIn posts";
    case "own_mentions":
      return `replies to and mentions of @${spec.xHandle} on X`;
    case "own_page_followers":
      return "followers of your company page on LinkedIn";
    case "own_followers":
      return `new X followers of @${spec.xHandle}`;
    case "people":
      return spec.event === "job_change" ? "people in a new role" : "new decision-makers";
    case "jobs":
      return `companies hiring: ${spec.search}`;
  }
}

function describeSent({ channel, leadId, text }: SentMessage) {
  return {
    lead_id: leadId,
    channel: channel ?? UNKNOWN_CHANNEL,
    text: cleanUntrustedText(text, MESSAGE_MAX_LENGTH),
  };
}

function nextStep({ contacted, found }: LeadOutcomeCounts): string {
  if (found === 0) {
    return "Tell the founder that no leads were found in this period, and call list_leads to see what there is, or get_report again with more days.";
  }

  if (contacted < CONTACTED_TO_COMPARE) {
    return `Show the founder the numbers, say that it is too early to compare with fewer than ${String(CONTACTED_TO_COMPARE)} leads contacted, and suggest contacting the ready leads from list_leads.`;
  }

  return "Tell the founder which signals, searches, channels and messages get replies and which do not. Suggest update_tracking for searches that bring only rejected leads, and update_template when one style of message clearly works better.";
}

export const getReportTool = defineTool({
  action: "readLeads",
  name: "get_report",
  title: "See what works",
  description:
    "Shows what became of the leads found in the last so many days: in total, by signal, by search and by channel, best first. Each lead counts for every step it reached, so a won lead is also in `meetings`, `replied` and `contacted`. `reply_rate` is the share of contacted leads that replied, in percent. `by_search` holds the searches with the most replies. `messages_with_reply` and `messages_without_reply` hold the latest messages as they were sent: compare them to see which style gets answers. Call it when the founder asks how it is going or what to change.",
  input: z.object({
    product_id: productIdSchema,
    days: z
      .int()
      .min(1)
      .max(365)
      .default(30)
      .describe(
        "Leads found in the last so many days, with everything that happened to them since.",
      ),
  }),
  hints: { readOnly: true, destructive: false },
  handler: async ({ organizationId }, { days, product_id: productId }) => {
    await productOf(organizationId, productId);
    const period = {
      foundAfter: new Date(Date.now() - days * time.ONE_DAY),
      organizationId,
    };
    const [{ byChannel, bySearch, bySignal, totals }, withReply, withoutReply] = await Promise.all([
      repositories.leadReport.countOutcomes({ ...period, searchLimit: MAX_SEARCHES }),
      repositories.leadReport.listSentMessages({ ...period, limit: MAX_MESSAGES, replied: true }),
      repositories.leadReport.listSentMessages({ ...period, limit: MAX_MESSAGES, replied: false }),
    ]);

    return {
      days,
      totals: withReplyRate(totals),
      by_signal: bySignal.map(withReplyRate),
      by_search: bySearch.map(({ spec, ...row }) => ({
        search: searchName(spec),
        ...withReplyRate(row),
      })),
      by_channel: byChannel.map(({ channel, ...row }) => ({
        channel: channel ?? UNKNOWN_CHANNEL,
        ...withReplyRate(row),
      })),
      messages_with_reply: withReply.map(describeSent),
      messages_without_reply: withoutReply.map(describeSent),
      next_step: nextStep(totals),
    };
  },
});

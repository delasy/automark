import {
  LeadStatus,
  type LeadWithContext,
  type MessageTemplate,
  type Product,
  repositories,
} from "@huglead/db";
import { time } from "@huglead/shared/constants";
import * as z from "zod";
import { topGradeOf } from "../lead-facts.js";
import { type MessagesInUse, messagesInUseOf } from "../lead-messages.js";
import { leadsFound } from "../leads-found.js";
import { setupIssueOf } from "../preview/setup-failure.js";
import { profileConstants } from "../profile/constants.js";
import {
  askWithReason,
  NO_PRODUCT,
  productIdSchema,
  productOf,
  SETUP_DELAYED_STEP,
} from "../profile/organization-product.js";
import { areFirstSearchesRunning } from "../profile/searches.js";
import { defineTool, type ToolResult } from "./define-tool.js";
import { describeFewLeads } from "./few-leads.js";
import {
  describeLead,
  describeMessages,
  describeSignal,
  LEAD_FIELDS_NOTE,
  LEADS_IN_PREPARATION,
} from "./lead-answer.js";

const EXCERPT_MAX_LENGTH = 500;

const NOTHING_NEW =
  "Tell the founder that nothing is new and that Huglead keeps searching, and check again tomorrow";

const NOTHING_NEW_YET =
  "Tell the founder that nothing is new yet and that more searches are running, and call list_leads again in two minutes";
const MORE_SEARCHES =
  "Also say that more searches are running, and call list_leads again in two minutes for more.";

const ASK_WHAT_HAPPENED =
  "Ask the founder what has happened with these leads since, and record it with record_outcomes.";
const NOTHING_LEFT = "There is nothing left to do for these leads.";

const FOUND_STEPS: Record<LeadStatus, string> = {
  new: "Tell the founder that the messages for these leads are still being written, and call list_leads again in a minute.",
  ready:
    "Show the founder each lead with its link, why now and its message; call get_playbook before sending the first one, and record_outcomes after sending.",
  contacted: ASK_WHAT_HAPPENED,
  replied: ASK_WHAT_HAPPENED,
  meeting: ASK_WHAT_HAPPENED,
  won: NOTHING_LEFT,
  rejected: NOTHING_LEFT,
  hidden:
    "Tell the founder that these people do not match who they look for, so Huglead writes no messages for them. They come back when what the founder looks for or excludes changes and they fit.",
};

interface Situation {
  counts: Record<LeadStatus, number>;
  found: boolean;
  product: Product;
  searching: boolean;
  status: LeadStatus;
  organizationId: string;
}

function bestMessage(
  lead: LeadWithContext,
  { bestChannel, messages }: MessagesInUse,
  templates: readonly MessageTemplate[],
) {
  const best = describeMessages(lead, messages, templates).find(
    ({ channel }) => channel === bestChannel,
  );

  return best === undefined
    ? null
    : { ...best, why_channel: best.channel === lead.channel ? lead.channelReason : null };
}

async function describeSituation({
  counts,
  found,
  product,
  searching,
  status,
  organizationId,
}: Situation): Promise<ToolResult> {
  const issue = found ? null : await setupIssueOf(product);

  if (issue === "delayed") {
    return { status: "no_leads", next_step: SETUP_DELAYED_STEP };
  }

  if (!found && product.status === "needs_description") {
    return { status: "no_leads", next_step: askWithReason(product, issue) };
  }

  const people = leadsFound(counts);
  const building = product.status === "building";
  const shortOfLeads =
    status === "ready" && people < profileConstants.leadGoal && product.status === "ready";
  const moreComing = shortOfLeads && searching;
  const fewLeads =
    shortOfLeads && !searching ? await describeFewLeads({ counts, organizationId }) : null;
  const few = fewLeads === null ? "" : ` ${fewLeads}`;

  if (found) {
    return {
      status: "found",
      next_step: `${FOUND_STEPS[status]}${moreComing ? ` ${MORE_SEARCHES}` : few}`,
    };
  }

  if (counts[status] > 0) {
    return {
      status: "no_leads",
      next_step: `${moreComing ? NOTHING_NEW_YET : NOTHING_NEW}; earlier leads exist, and list_leads without days and skip shows them.${few}`,
    };
  }

  if (building) {
    return {
      ...LEADS_IN_PREPARATION,
      next_step:
        "Tell the founder that Huglead is still reading the website, and call list_leads again in a minute.",
    };
  }

  if (status === "ready" && counts.new > 0) {
    return {
      ...LEADS_IN_PREPARATION,
      next_step: `Tell the founder that leads are being prepared, and call list_leads again in a minute.${few}`,
    };
  }

  if (status === "ready" && searching) {
    return {
      ...LEADS_IN_PREPARATION,
      next_step:
        "Tell the founder that searches are running, and call list_leads again in a minute.",
    };
  }

  return {
    status: "no_leads",
    next_step: fewLeads !== null && people === 0 ? fewLeads : `${NOTHING_NEW}.${few}`,
  };
}

export const listLeadsInput = z.object({
  product_id: productIdSchema,
  status: z
    .enum(LeadStatus)
    .default("ready")
    .describe(
      "Leads in this status. ready: not contacted yet, with a message to send. new: still being prepared. hidden: set aside because their company or country clearly does not match who the founder looks for, or is the founder's own.",
    ),
  days: z
    .int()
    .min(1)
    .max(90)
    .optional()
    .describe(
      "Only leads whose status changed in the last so many days. For ready leads that is when they became ready, so 1 shows what is new since yesterday.",
    ),
  limit: z.int().min(1).max(25).default(10).describe("How many leads to return."),
  skip: z
    .int()
    .min(0)
    .default(0)
    .describe("How many leads to pass over, for the pages after the first."),
});

export const listLeadsTool = defineTool({
  action: "readLeads",
  name: "list_leads",
  title: "List leads",
  description: `Lists people who showed in public that they may need the founder's product, best score first. Each lead has the link to the post or page behind it, why now, who it is, and a message ready to send. Call it first in a session about leads; one call is enough to show leads. When \`more\` is true, raise \`skip\` for the next page. \`preparing\` counts the leads still being looked up or written. When a lead's \`message\` is null, call get_lead for what to do. ${LEAD_FIELDS_NOTE}`,
  input: listLeadsInput,
  hints: { readOnly: true, destructive: false },
  handler: async ({ organizationId }, { days, limit, product_id: productId, skip, status }) => {
    const [product, leads, templates, counts, searching] = await Promise.all([
      productOf(organizationId, productId),
      repositories.lead.list({
        changedAfter: days === undefined ? undefined : new Date(Date.now() - days * time.ONE_DAY),
        limit: limit + 1,
        skip,
        statuses: [status],
        organizationId,
      }),
      repositories.messageTemplate.listByOrganizationId(organizationId),
      repositories.lead.countByStatus(organizationId),
      areFirstSearchesRunning(organizationId),
    ]);

    if (product === null) {
      return NO_PRODUCT;
    }

    const page = leads.slice(0, limit);
    const [pageGrades, inUseOf] = await Promise.all([
      repositories.signalGrade.listByLeadIds(page.map(({ id }) => id)),
      messagesInUseOf(page, product),
    ]);
    const grades = Map.groupBy(pageGrades, ({ leadId }) => leadId);

    const { next_step: nextStep, ...situation } = await describeSituation({
      counts,
      found: page.length > 0,
      product,
      searching,
      status,
      organizationId,
    });

    return {
      ...situation,
      leads: page.map((lead) => {
        const ownGrades = grades.get(lead.id) ?? [];
        const { topSignal } = lead;

        return {
          ...describeLead(lead, ownGrades),
          signal:
            topSignal === null
              ? null
              : describeSignal(topSignal, topGradeOf(lead, ownGrades), EXCERPT_MAX_LENGTH),
          message: bestMessage(lead, inUseOf(lead), templates),
        };
      }),
      more: leads.length > limit,
      preparing: counts.new,
      next_step: nextStep,
    };
  },
});

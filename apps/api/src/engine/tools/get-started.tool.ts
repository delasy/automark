import { type LeadStatus, type Product, repositories } from "@huglead/db";
import * as z from "zod";
import { teamPlanService } from "../../services/index.js";
import { leadsFound } from "../leads-found.js";
import { areFirstSearchesRunning } from "../profile/searches.js";
import { isBuildStalled } from "../profile/team-product.js";
import { defineTool } from "./define-tool.js";
import { describeFewLeads } from "./few-leads.js";

interface Standing {
  leads: Record<LeadStatus, number>;
  products: readonly Product[];
  searching: boolean;
  teamId: string;
}

async function nextStepFor({ leads, products, searching, teamId }: Standing): Promise<string> {
  if (products.length === 0) {
    return "Ask the founder for the address of their website, then call set_product with it.";
  }

  const undescribed = products.find(
    (product) => product.status === "needs_description" || isBuildStalled(product),
  );

  if (undescribed !== undefined) {
    return `Ask the founder what ${undescribed.url} sells and to whom, then call set_product with the same website and that description.`;
  }

  if (leads.ready > 0) {
    return `Call list_leads and show the founder the leads that are ready: ${String(leads.ready)}.`;
  }

  if (products.some(({ status }) => status === "building")) {
    return "Huglead is still reading the website and planning the searches. Call get_started again in two minutes.";
  }

  if (products.every(({ status }) => status === "paused")) {
    return "Tell the founder that no new leads arrive while the product is paused.";
  }

  if (leads.new > 0) {
    return "Tell the founder that leads were found and their messages are being written, and call list_leads in a minute.";
  }

  if (searching) {
    return "Tell the founder that searches are running, and call list_leads in a minute.";
  }

  if (leadsFound(leads) === 0) {
    return describeFewLeads({ counts: leads, teamId });
  }

  return "Tell the founder that nothing is waiting right now, and call get_started again tomorrow.";
}

export const getStarted = defineTool({
  name: "get_started",
  title: "Get started",
  description:
    "Says where this Huglead account stands and the one next step. Call it first in every conversation; it changes nothing.",
  input: z.object({}),
  hints: { readOnly: true, destructive: false },
  requiresPlan: false,
  handler: async ({ teamId }) => {
    const [products, leads, searching] = await Promise.all([
      repositories.product.listByTeamId(teamId),
      repositories.lead.countByStatus(teamId),
      areFirstSearchesRunning(teamId),
      teamPlanService.assertTeamAccessible(teamId),
    ]);

    return {
      plan: "active",
      products: products.map(({ id, name, url, status }) => ({
        product_id: id,
        name,
        website: url,
        status,
      })),
      leads_ready: leads.ready,
      next_step: await nextStepFor({ leads, products, searching, teamId }),
    };
  },
});

import { repositories, type Product } from "@huglead/db";
import * as z from "zod";
import { teamPlanService } from "../../services/index.js";
import { isBuildStalled } from "../profile/team-product.js";
import { defineTool } from "./define-tool.js";

function nextStepFor(products: readonly Product[], leadsReady: number): string {
  if (products.length === 0) {
    return "Ask the founder for the address of their website, then call set_product with it.";
  }

  const undescribed = products.find(
    (product) => product.status === "needs_description" || isBuildStalled(product),
  );

  if (undescribed !== undefined) {
    return `Ask the founder what ${undescribed.url} sells and to whom, then call set_product with the same website and that description.`;
  }

  if (leadsReady > 0) {
    return `Call list_leads and show the founder the leads that are ready: ${String(leadsReady)}.`;
  }

  if (products.some(({ status }) => status === "building")) {
    return "Huglead is still reading the website and planning the searches. Call get_started again in two minutes.";
  }

  if (products.every(({ status }) => status === "paused")) {
    return "Tell the founder that no new leads arrive while the product is paused.";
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
    const [products, leads] = await Promise.all([
      repositories.product.listByTeamId(teamId),
      repositories.lead.countByStatus(teamId),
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
      next_step: nextStepFor(products, leads.ready),
    };
  },
});

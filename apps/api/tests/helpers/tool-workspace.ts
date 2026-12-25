import { prisma, repositories, type Product } from "@huglead/db";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import { seedLead, seedTemplates } from "./engine-leads.js";
import { phraseQuery } from "./engine-source.js";

export interface ToolWorkspace {
  leadId: string;
  phrase: string;
  product: Pick<Product, "id" | "name" | "offer" | "url">;
  spellings: readonly string[];
}

export async function seedToolWorkspace(
  organizationId: string,
  name: string,
  url: string,
  spellings: readonly string[],
): Promise<ToolWorkspace> {
  const phrase = `${name} alternatives`;
  const product = await prisma.product.create({
    data: {
      organizationId,
      name,
      url,
      status: "ready",
      offer: `What ${name} offers`,
      competitors: [],
      painPoints: [],
      exclusions: [],
    },
  });
  const { query } = await subscribeProduct(phraseQuery(product, phrase));
  await seedTemplates(product);
  const { id: leadId } = await seedLead(product, {
    grade: { queryId: query.id },
    lead: { status: "ready", channel: "reply" },
    signal: { text: `Looking for ${name}` },
  });

  return { leadId, phrase, product, spellings };
}

export async function workspaceRows({ leadId, product: { id: productId } }: ToolWorkspace) {
  const where = { productId };

  return {
    product: await repositories.product.findById(productId),
    searches: await prisma.productQuery.findMany({ where, orderBy: { queryId: "asc" } }),
    leads: await prisma.lead.findMany({ where, orderBy: { id: "asc" } }),
    grades: await prisma.signalGrade.findMany({ where, orderBy: { signalId: "asc" } }),
    events: await prisma.leadEvent.findMany({ where: { leadId }, orderBy: { id: "asc" } }),
    templates: await prisma.messageTemplate.findMany({ where, orderBy: { channel: "asc" } }),
  };
}

export function toolInputs({ leadId, phrase, product, spellings }: ToolWorkspace) {
  const { id } = product;

  return {
    get_started: {},
    manage_billing: {},
    set_product: { website: spellings[0], description: "Reminds late payers." },
    get_product: { product_id: id },
    update_product: { product_id: id, voice: "Calm" },
    confirm_setup: { confirmation: "of-an-earlier-answer" },
    list_leads: { product_id: id },
    get_lead: { lead_id: leadId },
    get_templates: { product_id: id },
    update_template: { product_id: id, channel: "email", instructions: "Be brief." },
    update_tracking: { product_id: id, remove_phrases: [phrase] },
    record_outcomes: { outcomes: [{ lead_id: leadId, outcome: "contacted" }] },
    get_report: { product_id: id },
    get_playbook: { topic: "reply" },
  } satisfies Record<string, Record<string, unknown>>;
}

export type ToolName = keyof ReturnType<typeof toolInputs>;

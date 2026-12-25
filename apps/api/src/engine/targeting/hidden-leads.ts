import { LeadStatus, type LeadWithContext, type Product, repositories } from "@huglead/db";
import { enqueueAll } from "../enqueue.js";
import { companiesOf } from "../enrichment/company.js";
import { isMismatch, isOwnEmployee } from "./mismatch.js";

const LEADS_PER_CHECK = 50;

async function mismatchesOf(
  leads: readonly LeadWithContext[],
  product: Product,
): Promise<Set<string>> {
  const companies = await companiesOf(leads);

  return new Set(
    leads
      .filter(({ id, person }) => {
        const facts = { company: companies.get(id), person };
        return isOwnEmployee(facts, product) || isMismatch(facts, product);
      })
      .map(({ id }) => id),
  );
}

async function isMismatchNow(lead: LeadWithContext): Promise<boolean> {
  const product = await repositories.product.findById(lead.productId);
  return product !== null && (await mismatchesOf([lead], product)).size > 0;
}

export async function hideMismatch(leadId: string): Promise<boolean> {
  const lead = await repositories.lead.findById(leadId);

  if (
    lead === null ||
    !(await isMismatchNow(lead)) ||
    !(await repositories.lead.updateIfStatus(leadId, [LeadStatus.new], {
      status: LeadStatus.hidden,
    }))
  ) {
    return false;
  }

  const wasTargetingChanged = !(await isMismatchNow(lead));

  return !(
    wasTargetingChanged &&
    (await repositories.lead.updateIfStatus(leadId, [LeadStatus.hidden], {
      status: LeadStatus.new,
    }))
  );
}

async function moveBack(leadIds: readonly string[]): Promise<void> {
  const { hidden, new: waiting } = LeadStatus;
  const moved = await repositories.lead.moveStatus(leadIds, { from: hidden, to: waiting });

  try {
    await enqueueAll(moved.map((leadId) => ({ type: "lead.draft", leadId })));
  } catch (err) {
    await repositories.lead.moveStatus(moved, { from: waiting, to: hidden });
    throw err;
  }
}

export async function releaseHiddenLeads(productId: string): Promise<void> {
  const { hidden, new: waiting } = LeadStatus;
  const leadIds = await repositories.lead.listIdsByStatus(productId, [hidden]);
  await repositories.lead.moveStatus(leadIds, { from: hidden, to: waiting });
}

export async function bringBackLeads(productId: string): Promise<void> {
  let leads: LeadWithContext[];
  let afterId = "";

  do {
    leads = await repositories.lead.listNextByStatus({
      afterId,
      limit: LEADS_PER_CHECK,
      productId,
      status: LeadStatus.hidden,
    });
    const product = await repositories.product.findById(productId);

    if (product === null) {
      return;
    }

    const mismatches = await mismatchesOf(leads, product);
    const fitting = leads.map(({ id }) => id).filter((id) => !mismatches.has(id));
    await moveBack(fitting);
    afterId = leads.at(-1)?.id ?? afterId;
  } while (leads.length === LEADS_PER_CHECK);
}

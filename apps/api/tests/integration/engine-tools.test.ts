import type { LeadStatus, ProductStatus } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { profileConstants } from "../../src/engine/profile/constants.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import type { ToolOrganization } from "../../src/engine/tools/define-tool.js";
import { getStarted } from "../../src/engine/tools/get-started.tool.js";
import { manageBilling } from "../../src/engine/tools/manage-billing.tool.js";
import { env } from "../../src/env.js";
import { phraseQuery } from "../helpers/engine-source.js";

const { prisma } = await import("@huglead/db");

const TAG = `engine-tools-${randomUUID().slice(0, 8)}`;

async function paidOrganization(): Promise<ToolOrganization> {
  const [organizationId, userId] = [randomUUID(), randomUUID()];
  await prisma.user.create({
    data: { id: userId, name: TAG, email: `${userId}@${TAG}.example`, emailVerified: true },
  });
  await prisma.organization.create({
    data: {
      id: organizationId,
      name: TAG,
      slug: `${TAG}-${organizationId}`,
      members: { create: { userId, role: "owner" } },
      subscription: {
        create: {
          plan: "organization",
          status: "active",
          paddleSubscriptionId: `sub_${organizationId}`,
        },
      },
    },
  });

  return { organizationId, role: "owner", userId };
}

async function addProduct(
  { organizationId }: Pick<ToolOrganization, "organizationId">,
  name: string,
  status: ProductStatus,
) {
  return prisma.product.create({
    data: {
      organizationId,
      name,
      url: `https://${name}.example`,
      status,
      competitors: [],
      painPoints: [],
      exclusions: [],
    },
  });
}

async function addLeads(
  { organizationId }: Pick<ToolOrganization, "organizationId">,
  productId: string,
  statuses: LeadStatus[],
): Promise<void> {
  await prisma.lead.createMany({
    data: statuses.map((status) => ({
      organizationId,
      productId,
      status,
      personKey: randomUUID(),
      topScore: 80,
      messages: {},
    })),
  });
}

afterEach(async () => {
  await prisma.organization.deleteMany({ where: { name: TAG } });
  await prisma.user.deleteMany({ where: { name: TAG } });
  await prisma.signalQuery.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("get_started (integration)", () => {
  it("asks for a website when the organization has no product", async () => {
    await expect(getStarted.call(await paidOrganization(), {})).resolves.toEqual({
      plan: "active",
      role: "owner",
      products: [],
      leads_ready: 0,
      next_step: expect.stringMatching(/website.*set_product/u),
    });
  });

  it.each<[string, ProductStatus, LeadStatus[], RegExp]>([
    [
      "asks for a description before anything else",
      "needs_description",
      ["ready"],
      /https:\/\/acme\.example.*set_product.*same website/u,
    ],
    [
      "sends the assistant to the leads that are ready",
      "ready",
      ["ready", "ready", "new", "contacted"],
      /list_leads.*\b2\b/u,
    ],
    [
      "comes back in two minutes while the product is building",
      "building",
      ["new"],
      /get_started again in two minutes/u,
    ],
    ["says that no lead arrives while the product is paused", "paused", ["won"], /paused/u],
    [
      "says that the messages for the leads found are being written",
      "ready",
      ["new", "contacted"],
      /messages are being written.*list_leads in a minute/u,
    ],
    ["says that nothing is waiting", "ready", ["contacted"], /tomorrow/u],
  ])("%s", async (_state, productStatus, leadStatuses, nextStep) => {
    const organization = await paidOrganization();
    const { id, name, status, url } = await addProduct(organization, "acme", productStatus);
    await addLeads(organization, id, leadStatuses);

    await expect(getStarted.call(organization, {})).resolves.toEqual({
      plan: "active",
      role: "owner",
      products: [{ product_id: id, name, website: url, status }],
      leads_ready: leadStatuses.filter((leadStatus) => leadStatus === "ready").length,
      next_step: expect.stringMatching(nextStep),
    });
  });

  it("asks for a description once a build has stalled", async () => {
    const organization = await paidOrganization();
    const { id } = await addProduct(organization, "acme", "building");
    const updatedAt = new Date(Date.now() - profileConstants.buildStalledAfterMs);
    await prisma.product.update({ where: { id }, data: { updatedAt } });

    await expect(getStarted.call(organization, {})).resolves.toMatchObject({
      products: [{ product_id: id, status: "needs_description" }],
      next_step: expect.stringContaining("description"),
    });
  });

  it("says for 5 minutes that searches are running, and then that nobody was found once one has run", async () => {
    const organization = await paidOrganization();
    const product = await addProduct(organization, "searching", "ready");
    await addLeads(organization, product.id, ["rejected"]);
    const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * time.ONE_MINUTE);
    const { query } = await subscribeProduct(phraseQuery(product, "late invoices"), minutesAgo(4));
    const expectStep = async (step: RegExp) =>
      expect(getStarted.call(organization, {})).resolves.toMatchObject({
        next_step: expect.stringMatching(step),
      });

    await expectStep(/searches are running.*list_leads in a minute/u);

    await prisma.productQuery.updateMany({ data: { createdAt: minutesAgo(5) } });
    await expectStep(/have not finished yet.*keeps trying/u);

    await prisma.signalQuery.update({
      where: { id: query.id },
      data: { lastRunAt: minutesAgo(4) },
    });
    await expectStep(
      /nobody else was found asking.*on Reddit in the last 30 days.*update_tracking/u,
    );
  });

  it("asks for a description when a build has stalled, as set_product then starts it again", async () => {
    const organization = await paidOrganization();
    const { id } = await addProduct(organization, "stalled", "building");
    const updatedAt = new Date(Date.now() - 10 * time.ONE_MINUTE);
    await prisma.product.update({ where: { id }, data: { updatedAt } });

    await expect(getStarted.call(organization, {})).resolves.toMatchObject({
      next_step: expect.stringMatching(/https:\/\/stalled\.example.*set_product.*same website/u),
    });
  });

  it("asks for a website by the name of a product that has none", async () => {
    const organization = await paidOrganization();
    const { id } = await addProduct(organization, "Acme", "needs_description");
    await prisma.product.update({ where: { id }, data: { url: null } });

    const answer = await getStarted.call(organization, {});

    expect(answer).toMatchObject({
      products: [{ product_id: id, name: "Acme", website: null }],
      next_step: expect.stringMatching(/website.*"Acme".*set_product/u),
    });
    expect(answer.next_step).not.toMatch(/null|same website/u);
  });

  it("counts nothing of another organization", async () => {
    const [mine, theirs] = [await paidOrganization(), await paidOrganization()];
    const product = await addProduct(theirs, "theirs", "ready");
    await addLeads(theirs, product.id, ["ready"]);

    await expect(getStarted.call(mine, {})).resolves.toMatchObject({
      products: [],
      leads_ready: 0,
    });
  });
});

describe("manage_billing (integration)", () => {
  it("gives a paying organization its billing page", async () => {
    const organization = await paidOrganization();

    await expect(manageBilling.call(organization, {})).resolves.toEqual({
      plan: "active",
      billing_url: `${env.APP_URL}/${TAG}-${organization.organizationId}/settings/billing`,
      next_step: expect.any(String),
    });
  });

  it("does not know an organization the person is not in", async () => {
    const [mine, theirs] = [await paidOrganization(), await paidOrganization()];

    await expect(
      manageBilling.call({ ...mine, organizationId: theirs.organizationId }, {}),
    ).rejects.toMatchObject({ code: "not_found" });
  });
});

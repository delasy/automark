import type { LeadStatus, ProductStatus } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import { getStarted } from "../../src/engine/tools/get-started.tool.js";
import { manageBilling } from "../../src/engine/tools/manage-billing.tool.js";
import { env } from "../../src/env.js";
import { phraseQuery } from "../helpers/engine-source.js";

const { prisma } = await import("@huglead/db");

const TAG = `engine-tools-${randomUUID().slice(0, 8)}`;

interface SeededTeam {
  teamId: string;
  userId: string;
}

async function paidTeam(): Promise<SeededTeam> {
  const [teamId, userId] = [randomUUID(), randomUUID()];
  await prisma.user.create({
    data: { id: userId, name: TAG, email: `${userId}@${TAG}.example`, emailVerified: true },
  });
  await prisma.team.create({
    data: {
      id: teamId,
      name: TAG,
      slug: `${TAG}-${teamId}`,
      members: { create: { userId, role: "owner" } },
      subscription: {
        create: { plan: "team", status: "active", paddleSubscriptionId: `sub_${teamId}` },
      },
    },
  });

  return { teamId, userId };
}

async function addProduct({ teamId }: SeededTeam, name: string, status: ProductStatus) {
  return prisma.product.create({
    data: {
      teamId,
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
  { teamId }: SeededTeam,
  productId: string,
  statuses: LeadStatus[],
): Promise<void> {
  await prisma.lead.createMany({
    data: statuses.map((status) => ({
      teamId,
      productId,
      status,
      personKey: randomUUID(),
      topScore: 80,
      messages: {},
    })),
  });
}

afterEach(async () => {
  await prisma.team.deleteMany({ where: { name: TAG } });
  await prisma.user.deleteMany({ where: { name: TAG } });
  await prisma.signalQuery.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("get_started (integration)", () => {
  it("asks for a website when the team has no product", async () => {
    await expect(getStarted.call(await paidTeam(), {})).resolves.toEqual({
      plan: "active",
      products: [],
      leads_ready: 0,
      next_step: expect.stringMatching(/website.*set_product/u),
    });
  });

  it.each<[string, ProductStatus[], LeadStatus[], RegExp]>([
    [
      "asks for a description before anything else",
      ["paused", "needs_description"],
      ["ready"],
      /https:\/\/product-1\.example.*set_product.*same website/u,
    ],
    [
      "sends the assistant to the leads that are ready",
      ["building", "ready"],
      ["ready", "ready", "new", "contacted"],
      /list_leads.*\b2\b/u,
    ],
    [
      "comes back in two minutes while a product is building",
      ["paused", "building"],
      ["new"],
      /get_started again in two minutes/u,
    ],
    ["says that no lead arrives while everything is paused", ["paused"], ["won"], /paused/u],
    [
      "says that the messages for the leads found are being written",
      ["ready", "paused"],
      ["new", "contacted"],
      /messages are being written.*list_leads in a minute/u,
    ],
    ["says that nothing is waiting", ["ready", "paused"], ["contacted"], /tomorrow/u],
  ])("%s", async (_state, productStatuses, leadStatuses, nextStep) => {
    const team = await paidTeam();
    const products = [];

    for (const [index, status] of productStatuses.entries()) {
      products.push(await addProduct(team, `product-${String(index)}`, status));
    }

    await addLeads(team, products[0]?.id ?? "", leadStatuses);

    await expect(getStarted.call(team, {})).resolves.toEqual({
      plan: "active",
      products: products.map(({ id, name, status, url }) => ({
        product_id: id,
        name,
        website: url,
        status,
      })),
      leads_ready: leadStatuses.filter((status) => status === "ready").length,
      next_step: expect.stringMatching(nextStep),
    });
  });

  it("says for 5 minutes that searches are running, and then that nobody was found once one has run", async () => {
    const team = await paidTeam();
    const product = await addProduct(team, "searching", "ready");
    await addLeads(team, product.id, ["rejected"]);
    const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * time.ONE_MINUTE);
    const { query } = await subscribeProduct(phraseQuery(product, "late invoices"), minutesAgo(4));
    const expectStep = async (step: RegExp) =>
      expect(getStarted.call(team, {})).resolves.toMatchObject({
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
    const team = await paidTeam();
    const { id } = await addProduct(team, "stalled", "building");
    const updatedAt = new Date(Date.now() - 10 * time.ONE_MINUTE);
    await prisma.product.update({ where: { id }, data: { updatedAt } });

    await expect(getStarted.call(team, {})).resolves.toMatchObject({
      next_step: expect.stringMatching(/https:\/\/stalled\.example.*set_product.*same website/u),
    });
  });

  it("asks for a website by the name of a product that has none", async () => {
    const team = await paidTeam();
    const { id } = await addProduct(team, "Acme", "needs_description");
    await prisma.product.update({ where: { id }, data: { url: null } });

    const answer = await getStarted.call(team, {});

    expect(answer).toMatchObject({
      products: [{ product_id: id, name: "Acme", website: null }],
      next_step: expect.stringMatching(/website.*"Acme".*set_product/u),
    });
    expect(answer.next_step).not.toMatch(/null|same website/u);
  });

  it("counts nothing of another team", async () => {
    const [mine, theirs] = [await paidTeam(), await paidTeam()];
    const product = await addProduct(theirs, "theirs", "ready");
    await addLeads(theirs, product.id, ["ready"]);

    await expect(getStarted.call(mine, {})).resolves.toMatchObject({
      products: [],
      leads_ready: 0,
    });
  });
});

describe("manage_billing (integration)", () => {
  it("gives a paying team its billing page", async () => {
    const team = await paidTeam();

    await expect(manageBilling.call(team, {})).resolves.toEqual({
      plan: "active",
      billing_url: `${env.APP_URL}/${TAG}-${team.teamId}/settings/billing`,
      next_step: expect.any(String),
    });
  });

  it("does not know a team the person is not in", async () => {
    const [mine, theirs] = [await paidTeam(), await paidTeam()];

    await expect(
      manageBilling.call({ teamId: theirs.teamId, userId: mine.userId }, {}),
    ).rejects.toMatchObject({ code: "not_found" });
  });
});

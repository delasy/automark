import { prisma, type Product, type SignalQuery } from "@huglead/db";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consumeEngineBatch } from "../../src/engine/consumer.js";
import { storeSignals } from "../../src/engine/signals.js";
import type { NewSignal } from "../../src/engine/sources/adapter.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import { env } from "../../src/env.js";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import { batchOf, delivery } from "../helpers/engine-batch.js";
import { seedLead, storedLead } from "../helpers/engine-leads.js";
import { deliverGradeJobs, newSignal, resetEngine } from "../helpers/engine-source.js";
import { installFetchRoutes } from "../helpers/fetch-routes.js";
import { answerGrades, gradeFor } from "../helpers/grader.js";
import { deleteStarters, seedStarter, seedUnpaid, subscribePaying } from "../helpers/preview.js";

const MEMBER_URL = "https://linkedin.com/in/ACoAAExample";
const COMPANY_PAGE = "https://www.linkedin.com/company/novadesk";

let product: Product;
let query: SignalQuery;

function reactionOf(name: string, data: Partial<NewSignal> = {}): NewSignal {
  const profileUrl = `${MEMBER_URL}${name.split(" ")[0] ?? ""}`;

  return newSignal(`reaction:71:${randomUUID()}:own:${product.id}`, {
    authorHeadline: "Operations lead at Tern Labs",
    authorMemberUrl: profileUrl,
    authorName: name,
    authorProfileUrl: profileUrl,
    kind: "engaging_own",
    text: "Reacted to your LinkedIn post\n\nYour post: Our spring plan is out.",
    ...data,
  });
}

async function grade(...signals: NewSignal[]): Promise<void> {
  answerGrades((asked) => asked.map((signal) => gradeFor(signal, { fit: 90, kind: "engaging" })));
  await storeSignals(query, signals, new Date());
  await deliverGradeJobs();
}

async function leadKeys(): Promise<string[]> {
  const leads = await prisma.lead.findMany({ where: { productId: product.id } });
  return leads.map(({ personKey }) => personKey).toSorted();
}

beforeEach(async () => {
  env.OPENROUTER_API_KEY = "openrouter-test-key";
  await resetEngine();
  await deleteStarters();
  installFetchRoutes();
  product = await seedUnpaid({
    name: "Nova Desk",
    ownAccounts: {
      companyLinkedinUrl: COMPANY_PAGE,
      companyXHandle: "novadeskhq",
      personalLinkedinUrl: "https://www.linkedin.com/in/robin-example-1a2b",
    },
    url: "https://novadesk.example",
  });
  await subscribePaying(product.organizationId);
  ({ query } = await subscribeProduct({
    kind: "engaging_own",
    origin: "own",
    product,
    source: "linkedin",
    spec: { type: "own_posts", productId: product.id, linkedinUrl: COMPANY_PAGE },
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await resetEngine();
  await prisma.company.deleteMany({ where: { domain: "novadesk.example" } });
  await deleteStarters();
  await prisma.$disconnect();
});

describe("people who are no new leads though they engaged, on D1 (integration)", () => {
  it("are the founder, the members of the organization and the colleagues", async () => {
    const member = await seedStarter(`${randomUUID()}@novadesk.example`);
    await prisma.organizationMember.create({
      data: { organizationId: product.organizationId, role: "member", userId: member.id },
    });
    await prisma.signal.create({
      data: {
        ...newSignal("post:1", {
          authorMemberUrl: `${MEMBER_URL}R`,
          authorProfileUrl: "https://linkedin.com/in/robin-example-1a2b",
        }),
        source: "linkedin",
      },
    });

    await grade(
      reactionOf("R E", { authorHeadline: null }),
      reactionOf("Robin Example"),
      reactionOf("Robin Invented"),
      reactionOf("Sam Colleague", { authorHeadline: "Building Nova Desk" }),
      reactionOf("Pat Colleague", { authorHeadline: "Support @novadeskhq" }),
      reactionOf("Kim Outsider"),
    );

    await expect(leadKeys()).resolves.toEqual([`${MEMBER_URL}Kim`]);
    await expect(
      prisma.signalGrade.count({ where: { filterReason: "own_company", productId: product.id } }),
    ).resolves.toBe(5);
  });

  it("are the leads it already has, under whichever address they are known", async () => {
    const vanity = "https://linkedin.com/in/kim-outsider";
    const contacted = await seedLead(product, {
      lead: { personKey: vanity, status: "contacted" },
      signal: {
        authorMemberUrl: `${MEMBER_URL}Kim`,
        authorName: "Kim Outsider",
        authorProfileUrl: vanity,
        source: "linkedin",
      },
    });
    await seedLead(product, {
      lead: { personKey: "linkedin:pat-outsider", status: "contacted" },
      person: { profileUrl: "https://linkedin.com/in/pat-outsider" },
      signal: {
        authorMemberUrl: `${MEMBER_URL}Pat`,
        authorProfileUrl: "https://linkedin.com/in/pat-outsider",
        source: "linkedin",
      },
    });
    const onX = await seedLead(product, {
      lead: { personKey: "https://x.com/lee", status: "rejected" },
      signal: {
        authorHeadline: "Runs operations at @TernLabs",
        authorName: "Lee Outsider",
        authorProfileUrl: "https://x.com/lee",
        companyName: "Tern Labs",
        source: "x",
      },
    });

    await grade(
      reactionOf("Kim Outsider"),
      reactionOf("Pat Outsider"),
      reactionOf("Lee Outsider", { authorHeadline: "COO at Tern Labs" }),
    );

    await expect(leadKeys()).resolves.toEqual([
      vanity,
      "https://x.com/lee",
      "linkedin:pat-outsider",
    ]);
    await expect(storedLead(contacted.id)).resolves.toMatchObject({ status: "contacted" });
    await expect(storedLead(onX.id)).resolves.toMatchObject({ status: "rejected" });
    expect(sentJobs.filter(({ type }) => type === "lead.enrich")).toEqual([]);

    await grade(reactionOf("Lee Outsider", { authorHeadline: "COO at Heron" }));
    await expect(leadKeys()).resolves.toHaveLength(4);
  });

  it("are the people whose looked-up employer is the organization itself", async () => {
    const { id: companyId } = await prisma.company.upsert({
      where: { domain: "novadesk.example" },
      create: { domain: "novadesk.example", enrichedAt: new Date(), name: "Nova Desk" },
      update: { enrichedAt: new Date() },
    });
    const { id: leadId } = await seedLead(product, {
      person: { company: "Nova Desk", companyId, enrichedAt: new Date() },
    });
    const { id: productId } = product;

    await consumeEngineBatch(batchOf(delivery("enrich", { type: "lead.enrich", leadId })));
    await expect(storedLead(leadId)).resolves.toMatchObject({ status: "hidden" });

    await consumeEngineBatch(
      batchOf(
        delivery("apply", {
          type: "targeting.apply",
          productId,
          changedAt: new Date(0).toISOString(),
          addedCompetitors: [],
          addedKeywords: [],
          haveTargetsChanged: true,
          removedCompetitors: [],
          removedKeywords: [],
        }),
      ),
    );
    await expect(storedLead(leadId)).resolves.toMatchObject({ status: "hidden" });
    expect(sentJobs.filter(({ type }) => type === "lead.draft")).toEqual([]);
  });
});

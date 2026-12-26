import type { LeadMessage, LeadMessages } from "@huglead/storage-values";
import type { Prisma } from "@prisma/client";
import fc from "fast-check";
import assert from "node:assert/strict";
import { beforeEach, describe, expect, it } from "vitest";
import { D1_MAX_BOUND_PARAMETERS } from "../../src/d1-columns.js";
import { LeadRepository, type LeadUpsert } from "../../src/repositories/lead.repository.js";
import {
  seedLead,
  seedOrganization,
  seedPerson,
  seedProduct,
  seedSignal,
  seedSubscription,
} from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();
const PROPERTY_TIMEOUT_MS = 60_000;

const ADA = "https://forum.example/user/ada";
const OWNER = { organizationId: "t_1", productId: "p_1" };
const LONG_AGO = new Date("2026-01-01T00:00:00.000Z");
const FOUND = {
  ...OWNER,
  personKey: ADA,
  topScore: 75,
  topSignalId: "s_1",
} satisfies LeadUpsert;
const DRAFT: LeadMessages = {
  direct: { subject: null, text: "Invented draft", templateVersion: 1 },
};

const message: fc.Arbitrary<LeadMessage> = fc.record({
  subject: fc.option(fc.string({ unit: "binary", maxLength: 30 }), { nil: null }),
  text: fc.string({ unit: "binary", minLength: 1, maxLength: 60 }),
  templateVersion: fc.integer({ min: 1 }),
});
const messages: fc.Arbitrary<LeadMessages> = fc.record(
  { reply: message, direct: message, email: message },
  { requiredKeys: [] },
);

function leads(): LeadRepository {
  return new LeadRepository(d1.client);
}

async function seedOwnLead(
  id: string,
  data: Partial<Prisma.LeadUncheckedCreateInput> = {},
): Promise<void> {
  await seedLead(d1.client, id, OWNER, data);
}

function idsOf(rows: readonly { id: string }[]): string[] {
  return rows.map(({ id }) => id);
}

beforeEach(async () => {
  await seedOrganization(d1.client, "t_1");
  await seedOrganization(d1.client, "t_2");
  await seedProduct(d1.client, "p_1", "t_1");
  await seedProduct(d1.client, "p_2", "t_2");
  await seedSignal(d1.client, "s_1");
  await seedSignal(d1.client, "s_2");
});

describe("LeadRepository.listPostTexts on D1", () => {
  it("lists every post of a product's latest leads, oldest lead first", async () => {
    const texts = {
      s_3: "Late payers\n\nAny tips?",
      s_4: "Late payers",
      s_5: "Late payers a month before",
      s_6: "Late payers\n\nOf another product",
      s_7: "Late payers\n\nBehind the top post",
    };

    for (const [id, text] of Object.entries(texts)) {
      await seedSignal(d1.client, id, { text });
    }

    await seedOwnLead("l_new", { personKey: ADA, topSignalId: "s_3" });
    await seedOwnLead("l_old", { createdAt: LONG_AGO, topSignalId: "s_4" });
    await seedOwnLead("l_before", {
      createdAt: new Date(LONG_AGO.getTime() - 1),
      topSignalId: "s_5",
    });
    await seedOwnLead("l_none", { topSignalId: null });
    await d1.client.signalGrade.create({ data: { ...OWNER, leadId: "l_old", signalId: "s_7" } });
    await seedLead(
      d1.client,
      "l_foreign",
      { organizationId: "t_2", productId: "p_2" },
      { topSignalId: "s_6" },
    );

    const listed = await leads().listPostTexts({ foundSince: LONG_AGO, productId: "p_1" });
    const post = { kind: "asking", source: "reddit" };
    const old = { ...post, leadId: "l_old", personKey: "reddit:l_old" };

    expect(listed).toHaveLength(3);
    expect(listed.slice(0, 2)).toEqual(
      expect.arrayContaining([
        { ...old, text: texts.s_4 },
        { ...old, text: texts.s_7 },
      ]),
    );
    expect(listed[2]).toEqual({ ...post, leadId: "l_new", personKey: ADA, text: texts.s_3 });
  });
});

describe("LeadRepository.upsertForPerson on D1", () => {
  it("keeps one lead per product and person, with the higher score and its signal", async () => {
    const results = await Promise.all([
      leads().upsertForPerson(FOUND),
      leads().upsertForPerson({ ...FOUND, topScore: 90, topSignalId: "s_2" }),
    ]);
    const elsewhere = await leads().upsertForPerson({
      ...FOUND,
      organizationId: "t_2",
      productId: "p_2",
    });
    const weaker = await leads().upsertForPerson({ ...FOUND, topScore: 89 });

    expect(results.map(({ created }) => created).toSorted()).toEqual([false, true]);
    expect(elsewhere).toMatchObject({ created: true, lead: { topScore: 75, topSignalId: "s_1" } });
    expect(weaker).toMatchObject({
      created: false,
      lead: { status: "new", messages: {}, personId: null, topScore: 90, topSignalId: "s_2" },
    });
    await expect(d1.client.lead.count({ where: { productId: "p_1" } })).resolves.toBe(1);
  });

  it("raises the score of a lead already worked on without touching the work or the signal behind it", async () => {
    await seedPerson(d1.client, "ada", { profileUrl: ADA });
    const worked = {
      personKey: ADA,
      personId: "ada",
      status: "contacted",
      statusChangedAt: LONG_AGO,
      messages: DRAFT,
      topSignalId: "s_1",
    } as const;
    await seedOwnLead("l_1", { ...worked, topScore: 75 });

    const { lead } = await leads().upsertForPerson({
      ...FOUND,
      topScore: 76,
      topSignalId: "s_2",
    });

    expect(lead).toMatchObject({ ...worked, id: "l_1", topScore: 76 });
  });

  it("moves a hidden lead to a better signal and keeps it hidden", async () => {
    const hidden = { personKey: ADA, status: "hidden", statusChangedAt: LONG_AGO } as const;
    await seedOwnLead("l_1", { ...hidden, topScore: 75, topSignalId: "s_1" });

    await leads().upsertForPerson({ ...FOUND, topScore: 90, topSignalId: "s_2" });
    const { lead } = await leads().upsertForPerson({ ...FOUND, topScore: 89 });

    expect(lead).toMatchObject({ ...hidden, id: "l_1", topScore: 90, topSignalId: "s_2" });
  });
});

describe("LeadRepository messages on D1", () => {
  it(
    "stores and reads back every set of messages as written",
    async () => {
      await seedOwnLead("l_1");

      await fc.assert(
        fc.asyncProperty(messages, async (written) => {
          await expect(leads().update("l_1", { messages: written })).resolves.toMatchObject({
            messages: written,
          });

          const read = await leads().findById("l_1");
          expect(read?.messages).toEqual(written);
        }),
        { numRuns: 25 },
      );
    },
    PROPERTY_TIMEOUT_MS,
  );

  it("refuses messages it could not read back, before anything is stored", async () => {
    await seedOwnLead("l_1", { messages: DRAFT });
    const empty = { reply: { subject: null, text: "", templateVersion: 1 } };

    await expect(leads().update("l_1", { status: "ready", messages: empty })).rejects.toThrow(
      "lead.messages",
    );
    await expect(
      leads().updateIfStatus("l_1", ["new"], { status: "ready", messages: empty }),
    ).rejects.toThrow("lead.messages");

    await expect(leads().findById("l_1")).resolves.toMatchObject({
      status: "new",
      messages: DRAFT,
    });
  });

  it("saves each message of a ready lead only over an older one, and keeps the other channels", async () => {
    const message = (text: string, templateVersion: number) => ({
      subject: null,
      text,
      templateVersion,
    });
    const messages = { reply: message("Reply 2", 2), direct: message("Direct 1", 1) };
    await seedOwnLead("l_1", { status: "ready", messages });
    await seedOwnLead("l_2", { status: "contacted", messages });

    for (const id of ["l_1", "l_2"]) {
      await leads().saveReadyMessages(id, {
        reply: message("Reply 1", 1),
        email: message('Email "1"\n\u0000', 1),
      });
      await leads().saveReadyMessages(id, { direct: message("Direct 2", 2) });
    }

    await expect(leads().findById("l_1")).resolves.toMatchObject({
      messages: {
        reply: message("Reply 2", 2),
        direct: message("Direct 2", 2),
        email: message('Email "1"\n\u0000', 1),
      },
    });
    await expect(leads().findById("l_2")).resolves.toMatchObject({ messages });
    await expect(leads().saveReadyMessages("l_1", { reply: message("", 3) })).rejects.toThrow(
      "lead.messages",
    );
  });

  it("names the messages column when it holds something else", async () => {
    await seedOwnLead("l_1", { messages: { fax: { text: "Invented" } } });

    await expect(leads().findById("l_1")).rejects.toThrow("lead.messages");
  });
});

describe("LeadRepository updates on D1", () => {
  it("leaves a lead contacted in the meantime alone and says so", async () => {
    await seedOwnLead("l_1", { status: "contacted", statusChangedAt: LONG_AGO });
    await seedOwnLead("l_2", { status: "ready", statusChangedAt: LONG_AGO });
    const before = await leads().findById("l_1");

    await expect(
      leads().updateIfStatus("l_1", ["new", "ready"], { messages: DRAFT }),
    ).resolves.toBe(false);
    await expect(
      leads().updateIfStatus("l_2", ["new", "ready"], { messages: DRAFT }),
    ).resolves.toBe(true);

    await expect(leads().findById("l_1")).resolves.toEqual(before);
    await expect(leads().findById("l_2")).resolves.toMatchObject({
      messages: DRAFT,
      statusChangedAt: LONG_AGO,
    });
  });

  it("records what was sent only over the state it was decided on", async () => {
    await seedOwnLead("l_1", { status: "contacted" });
    const read = await leads().findById("l_1");
    assert(read);

    await expect(leads().updateIfOutcomeUnchanged(read, { sentChannel: "email" })).resolves.toBe(
      true,
    );
    const filled = await leads().findById("l_1");
    expect(filled).toMatchObject({ status: "contacted", sentChannel: "email", sentText: null });

    await expect(
      leads().updateIfOutcomeUnchanged(read, { sentChannel: "direct", sentText: "Late" }),
    ).resolves.toBe(false);
    await expect(leads().findById("l_1")).resolves.toEqual(filled);
  });

  it("dates a status change, and only a status change", async () => {
    await seedOwnLead("l_1", { statusChangedAt: LONG_AGO });
    const started = Date.now();

    const enriched = await leads().update("l_1", { channel: "email", channelReason: "Has one" });
    expect(enriched).toMatchObject({ channel: "email", statusChangedAt: LONG_AGO });

    const ready = await leads().update("l_1", { status: "ready" });
    expect(ready.status).toBe("ready");
    expect(ready.statusChangedAt.getTime()).toBeGreaterThanOrEqual(started);

    await d1.client.lead.update({ where: { id: "l_1" }, data: { statusChangedAt: LONG_AGO } });
    await leads().updateIfStatus("l_1", ["ready"], { status: "contacted" });
    const contacted = await leads().findById("l_1");
    expect(contacted?.status).toBe("contacted");
    expect(contacted?.statusChangedAt.getTime()).toBeGreaterThanOrEqual(started);
  });
});

describe("LeadRepository.moveStatus on D1", () => {
  it("moves the leads still in the first status, dates the change and names those alone", async () => {
    await seedOwnLead("l_1", { status: "hidden", statusChangedAt: LONG_AGO });
    await seedOwnLead("l_2", { status: "hidden", statusChangedAt: LONG_AGO });
    await seedOwnLead("l_ready", { status: "ready", statusChangedAt: LONG_AGO });
    await seedOwnLead("l_left", { status: "hidden", statusChangedAt: LONG_AGO });
    const started = Date.now();
    const move = async () =>
      leads().moveStatus(["l_1", "l_2", "l_ready", "l_none"], { from: "hidden", to: "new" });

    const moved = await Promise.all([move(), move()]);

    expect(moved.flat().toSorted()).toEqual(["l_1", "l_2"]);
    const rows = await d1.client.lead.findMany({ orderBy: { id: "asc" } });
    expect(rows.map(({ id, status }) => [id, status])).toEqual([
      ["l_1", "new"],
      ["l_2", "new"],
      ["l_left", "hidden"],
      ["l_ready", "ready"],
    ]);
    expect(rows.map(({ statusChangedAt }) => statusChangedAt.getTime() >= started)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it("moves more leads than one statement can name, and nothing for no lead", async () => {
    const ids = Array.from({ length: 150 }, (_, index) => `l_${String(index)}`);
    await d1.client.lead.createMany({
      data: ids.map((id) => ({
        ...OWNER,
        id,
        messages: {},
        personKey: id,
        status: "hidden" as const,
        topScore: 80,
      })),
    });

    await expect(leads().moveStatus([], { from: "hidden", to: "new" })).resolves.toEqual([]);
    const moved = await leads().moveStatus(ids, { from: "hidden", to: "new" });

    expect(moved.toSorted()).toEqual(ids.toSorted());
    await expect(d1.client.lead.count({ where: { status: "new" } })).resolves.toBe(ids.length);
  });
});

describe("LeadRepository.takeWithoutMessage on D1", () => {
  const now = new Date("2026-03-01T12:00:00.000Z");
  const hoursAgo = (hours: number): Date => new Date(now.getTime() - hours * 3_600_000);
  const take = async (limit = 10, refusedBefore = LONG_AGO): Promise<string[]> =>
    idsOf(
      await leads().takeWithoutMessage({ limit, now, refusedBefore, untouchedSince: hoursAgo(1) }),
    );

  beforeEach(async () => {
    await seedSubscription(d1.client, "t_1", { status: "active" });
  });

  it("puts paid leads without a message back to new, best first, and leaves the rest alone", async () => {
    const untouched = { statusChangedAt: hoursAgo(2), updatedAt: hoursAgo(1) };
    await seedOwnLead("l_ready", { ...untouched, status: "ready", topScore: 70 });
    await seedOwnLead("l_new", { ...untouched, topScore: 90 });
    await seedOwnLead("l_low", { ...untouched, topScore: 60 });
    await seedOwnLead("l_written", { ...untouched, status: "ready", messages: DRAFT });
    await seedOwnLead("l_hidden", { ...untouched, status: "hidden" });
    await seedOwnLead("l_sent", { ...untouched, status: "contacted" });
    await seedOwnLead("l_fresh", { ...untouched, updatedAt: hoursAgo(0.9) });
    await seedLead(d1.client, "l_unpaid", { organizationId: "t_2", productId: "p_2" }, untouched);

    await expect(take(2)).resolves.toEqual(expect.arrayContaining(["l_new", "l_ready"]));
    await expect(leads().findById("l_ready")).resolves.toMatchObject({
      status: "new",
      statusChangedAt: now,
      updatedAt: now,
    });
    await expect(leads().findById("l_new")).resolves.toMatchObject({
      status: "new",
      statusChangedAt: hoursAgo(2),
    });
    await expect(take()).resolves.toEqual(["l_low"]);
    await expect(take()).resolves.toEqual([]);
  });

  it("leaves a ready lead to the founder's own template, but not one that isn't ready yet", async () => {
    const untouched = { statusChangedAt: hoursAgo(2), updatedAt: hoursAgo(1) };
    await seedOwnLead("l_ready", { ...untouched, status: "ready" });
    await seedOwnLead("l_new", untouched);
    await d1.client.product.update({ where: { id: "p_1" }, data: { messageMode: "template" } });
    await d1.client.messageTemplate.create({
      data: { ...OWNER, id: "m_1", channel: "direct", fixedText: "Hi", instructions: "", text: "" },
    });

    await expect(take()).resolves.toEqual(["l_new"]);
  });

  it("waits as long again as the lead had waited at its last try, however old the lead is", async () => {
    const old = { createdAt: LONG_AGO, updatedAt: hoursAgo(8) };
    await seedOwnLead("l_due", { ...old, statusChangedAt: hoursAgo(16) });
    await seedOwnLead("l_early", { ...old, statusChangedAt: hoursAgo(17) });

    await expect(take()).resolves.toEqual(["l_due"]);
  });

  it("takes a lead tried before the provider answered again at once, and only once", async () => {
    await seedOwnLead("l_refused", { statusChangedAt: hoursAgo(9), updatedAt: hoursAgo(1) });
    await seedOwnLead("l_after", { statusChangedAt: hoursAgo(9), updatedAt: hoursAgo(0.4) });

    await expect(take(10, hoursAgo(0.5))).resolves.toEqual(["l_refused"]);
    await expect(take(10, hoursAgo(0.5))).resolves.toEqual([]);
  });

  it("takes the lead tried longest ago to try one, whatever its score, and the next one after it", async () => {
    await seedOwnLead("l_best", { topScore: 90, updatedAt: hoursAgo(1) });
    await seedOwnLead("l_oldest", { topScore: 60, updatedAt: hoursAgo(2) });
    await seedOwnLead("l_fresh", { updatedAt: hoursAgo(0.1) });
    const takeOne = async () =>
      leads().takeLongestWithoutTry({ now, untouchedSince: hoursAgo(0.25) });

    await expect(takeOne()).resolves.toMatchObject({ id: "l_oldest" });
    await expect(takeOne()).resolves.toMatchObject({ id: "l_best" });
    await expect(takeOne()).resolves.toBeNull();
  });
});

describe("LeadRepository reads on D1", () => {
  it("lists a product's ready leads with their messages, best first", async () => {
    await seedPerson(d1.client, "ada", { name: "Ada Invented" });
    await seedOwnLead("l_low", { status: "ready", topScore: 60 });
    await seedOwnLead("l_best", {
      messages: DRAFT,
      personId: "ada",
      status: "ready",
      topScore: 90,
      topSignalId: "s_1",
    });
    await seedOwnLead("l_last", { status: "ready", topScore: 50 });
    await seedOwnLead("l_sent", { status: "contacted", topScore: 99 });
    const other = { organizationId: "t_2", productId: "p_2" };
    await seedLead(d1.client, "l_other", other, { status: "ready", topScore: 99 });

    const unsent = await leads().listUnsent({ limit: 2, productId: "p_1" });

    expect(idsOf(unsent)).toEqual(["l_best", "l_low"]);
    expect(unsent[0]).toMatchObject({
      messages: DRAFT,
      person: { name: "Ada Invented" },
      topSignal: { source: expect.any(String) },
    });
  });

  it("pages through a product's leads of one status in the order of their ids", async () => {
    await seedPerson(d1.client, "ada", { name: "Ada Invented" });
    await seedOwnLead("l_b", { status: "hidden", personId: "ada", topSignalId: "s_1" });
    await seedOwnLead("l_a", { status: "hidden" });
    await seedOwnLead("l_c", { status: "hidden" });
    await seedOwnLead("l_new");
    await seedLead(
      d1.client,
      "l_organization",
      { organizationId: "t_2", productId: "p_2" },
      { status: "hidden" },
    );
    const hidden = { limit: 2, productId: "p_1", status: "hidden" } as const;

    const first = await leads().listNextByStatus({ ...hidden, afterId: "" });

    expect(idsOf(first)).toEqual(["l_a", "l_b"]);
    expect(first[1]).toMatchObject({ person: { name: "Ada Invented" }, topSignal: { id: "s_1" } });
    expect(idsOf(await leads().listNextByStatus({ ...hidden, afterId: "l_b" }))).toEqual(["l_c"]);
    await expect(leads().listNextByStatus({ ...hidden, afterId: "l_c" })).resolves.toEqual([]);
  });

  it("finds a lead with its person and best signal, for a founder only inside their organization", async () => {
    await seedPerson(d1.client, "ada", { name: "Ada Invented" });
    await seedOwnLead("l_1", { personId: "ada", topSignalId: "s_1" });
    await seedOwnLead("l_bare");
    const context = {
      id: "l_1",
      person: { id: "ada", name: "Ada Invented" },
      topSignal: { id: "s_1", text: "Invented post s_1" },
    };

    await expect(leads().findByIdAndOrganizationId("l_1", "t_1")).resolves.toMatchObject(context);
    await expect(leads().findByIdAndOrganizationId("l_1", "t_2")).resolves.toBeNull();
    await expect(leads().findById("l_1")).resolves.toMatchObject(context);
    await expect(leads().findById("l_bare")).resolves.toMatchObject({
      person: null,
      topSignal: null,
    });
    await expect(leads().findById("l_none")).resolves.toBeNull();
  });

  it("lists an organization's leads by score, then newest first", async () => {
    await seedOwnLead("l_old", { topScore: 80, createdAt: new Date("2026-02-01T00:00:00Z") });
    await seedOwnLead("l_new", { topScore: 80, createdAt: new Date("2026-02-02T00:00:00Z") });
    await seedOwnLead("l_low", { topScore: 70, status: "ready", topSignalId: "s_1" });
    await seedOwnLead("l_won", { topScore: 99, status: "won" });
    await seedLead(
      d1.client,
      "l_organization",
      { organizationId: "t_2", productId: "p_2" },
      { topScore: 95 },
    );
    const open = { limit: 10, statuses: ["new", "ready"], organizationId: "t_1" } as const;

    const all = await leads().list(open);
    const best = await leads().list({ ...open, limit: 2 });

    expect(idsOf(all)).toEqual(["l_new", "l_old", "l_low"]);
    expect(all.at(-1)?.topSignal).toMatchObject({ id: "s_1" });
    expect(idsOf(best)).toEqual(["l_new", "l_old"]);
  });

  it("counts a paying organization's leads of a window and lists the best of them", async () => {
    const createdSince = new Date("2026-06-01T07:00:00.000Z");
    const createdBefore = new Date("2026-06-02T07:00:00.000Z");
    const justBefore = (date: Date): Date => new Date(date.getTime() - 1);
    const window = { createdBefore, createdSince, statuses: ["new", "ready"] } as const;
    const top = { ...window, limit: 2, organizationId: "t_1" };
    await seedOwnLead("l_first", { createdAt: createdSince });
    await seedOwnLead("l_last", { createdAt: justBefore(createdBefore), topSignalId: "s_1" });
    await seedOwnLead("l_best", { createdAt: createdSince, status: "ready", topScore: 90 });
    await seedOwnLead("l_early", { createdAt: justBefore(createdSince), topScore: 99 });
    await seedOwnLead("l_late", { createdAt: createdBefore, topScore: 99 });
    await seedOwnLead("l_won", { createdAt: createdSince, status: "won", topScore: 99 });
    await seedLead(
      d1.client,
      "l_organization",
      { organizationId: "t_2", productId: "p_2" },
      { createdAt: createdSince },
    );

    await expect(leads().listTopOfPayingOrganization(top)).resolves.toEqual({
      count: 0,
      leads: [],
    });

    await seedSubscription(d1.client, "t_1");
    const { count, leads: best } = await leads().listTopOfPayingOrganization(top);

    expect(count).toBe(3);
    expect(idsOf(best)).toEqual(["l_best", "l_last"]);
    expect(best[1]?.topSignal).toMatchObject({ id: "s_1" });
  });

  it("pages through the leads whose status changed since a date, equal ones in a fixed order", async () => {
    const since = new Date("2026-02-02T00:00:00Z");
    const createdAt = new Date("2026-02-01T00:00:00Z");
    await seedOwnLead("l_b", { createdAt, statusChangedAt: since });
    await seedOwnLead("l_a", { createdAt, statusChangedAt: since });
    await seedOwnLead("l_c", { createdAt, statusChangedAt: since });
    await seedOwnLead("l_before", { topScore: 99, statusChangedAt: new Date(since.getTime() - 1) });
    const page = {
      changedAfter: since,
      limit: 2,
      statuses: ["new"],
      organizationId: "t_1",
    } as const;

    expect(idsOf(await leads().list(page))).toEqual(["l_a", "l_b"]);
    expect(idsOf(await leads().list({ ...page, skip: 2 }))).toEqual(["l_c"]);
    await expect(leads().list({ ...page, skip: 3 })).resolves.toEqual([]);
  });

  it("lists a product's latest outcomes, most recently decided first", async () => {
    await seedOwnLead("l_first", {
      status: "rejected",
      rejectionReason: "Too small",
      statusChangedAt: new Date("2026-02-01T00:00:00Z"),
    });
    await seedOwnLead("l_last", {
      status: "rejected",
      statusChangedAt: new Date("2026-02-03T00:00:00Z"),
    });
    await seedOwnLead("l_second", {
      status: "rejected",
      rejectionReason: "An agency",
      statusChangedAt: new Date("2026-02-02T00:00:00Z"),
    });
    await seedOwnLead("l_open");
    await seedLead(
      d1.client,
      "l_organization",
      { organizationId: "t_2", productId: "p_2" },
      { status: "rejected" },
    );

    const recent = await leads().listRecentByStatus({
      limit: 2,
      productId: "p_1",
      statuses: ["rejected"],
    });
    const ids = await leads().listIdsByStatus("p_1", ["new", "rejected"]);

    expect(recent).toMatchObject([
      { id: "l_last", rejectionReason: null },
      { id: "l_second", rejectionReason: "An agency" },
    ]);
    expect(ids.toSorted()).toEqual(["l_first", "l_last", "l_open", "l_second"]);
  });

  it("counts an organization's leads for every status, 0 included", async () => {
    await seedOrganization(d1.client, "t_none");
    await seedOwnLead("l_1");
    await seedOwnLead("l_2");
    await seedOwnLead("l_3", { status: "won" });
    await seedLead(
      d1.client,
      "l_organization",
      { organizationId: "t_2", productId: "p_2" },
      { status: "ready" },
    );
    const none = {
      new: 0,
      ready: 0,
      contacted: 0,
      replied: 0,
      meeting: 0,
      won: 0,
      rejected: 0,
      hidden: 0,
    };

    await expect(leads().countByStatus("t_1")).resolves.toEqual({ ...none, new: 2, won: 1 });
    await expect(leads().countByStatus("t_none")).resolves.toEqual(none);
  });

  it("names each organization that has one of the leads once, and none for an unknown lead", async () => {
    await seedOwnLead("l_1");
    await seedOwnLead("l_2");
    await seedLead(d1.client, "l_other", { organizationId: "t_2", productId: "p_2" });

    const both = await leads().listOrganizationIds(["l_1", "l_2", "l_other", "l_none"]);

    expect(both.toSorted()).toEqual(["t_1", "t_2"]);
    await expect(leads().listOrganizationIds(["l_none"])).resolves.toEqual([]);
  });

  it("lists the leads a product found first, decided or not, without the hidden ones", async () => {
    const found = (hour: number) => ({ createdAt: new Date(LONG_AGO.getTime() + hour) });
    await seedOwnLead("l_4", { ...found(4), topScore: 99 });
    await seedOwnLead("l_3b", found(3));
    await seedOwnLead("l_3a", { ...found(3), status: "rejected" });
    await seedOwnLead("l_2", { ...found(2), status: "hidden" });
    await seedOwnLead("l_1", { ...found(1), topSignalId: "s_1" });
    await seedLead(d1.client, "l_other", { organizationId: "t_2", productId: "p_2" }, found(0));

    const first = await leads().listFirstFound({ limit: 3, productId: "p_1" });

    expect(idsOf(first)).toEqual(["l_1", "l_3a", "l_3b"]);
    expect(first[0]?.topSignal).toMatchObject({ id: "s_1" });
  });

  it("lists when each lead of a product was found and hidden, the first found first", async () => {
    const at = (hour: number) => new Date(LONG_AGO.getTime() + hour);
    const second = { createdAt: at(2), statusChangedAt: at(3) };
    const first = { createdAt: at(1), statusChangedAt: at(4) };
    await seedOwnLead("l_second", { ...second, status: "hidden" });
    await seedOwnLead("l_first", { ...first, status: "hidden" });
    await seedOwnLead("l_new", { createdAt: at(1) });

    await expect(leads().listHidden("p_1")).resolves.toEqual([
      { ...first, id: "l_first" },
      { ...second, id: "l_second" },
    ]);
    await expect(leads().listHidden("p_2")).resolves.toEqual([]);
  });

  it("lists a product's leads of one person, by any of many profiles or by name", async () => {
    await seedPerson(d1.client, "ada", { profileUrl: ADA });
    await seedPerson(d1.client, "cy", { name: "Cy Example" });
    await seedSignal(d1.client, "s_named", { authorName: "Cy Example" });
    await seedOwnLead("l_person", { personId: "ada" });
    await seedOwnLead("l_key", { personKey: "https://forum.example/user/bo" });
    await seedOwnLead("l_named", { personId: "cy" });
    await seedOwnLead("l_author", { topSignalId: "s_named" });
    await seedOwnLead("l_unnamed", { topSignalId: "s_1" });
    await seedLead(
      d1.client,
      "l_other",
      { organizationId: "t_2", productId: "p_2" },
      { personId: "ada" },
    );
    const strangers = Array.from({ length: D1_MAX_BOUND_PARAMETERS }, (_, index) => `x-${index}`);

    const ofPerson = (name: string | null) =>
      leads().listByIdentity({
        name,
        productId: "p_1",
        profileUrls: [ADA, ...strangers, "https://forum.example/user/bo"],
      });

    expect(idsOf(await ofPerson(null)).toSorted()).toEqual(["l_key", "l_person"]);
    expect(new Set(idsOf(await ofPerson("Cy Example")))).toEqual(
      new Set(["l_author", "l_key", "l_named", "l_person"]),
    );
  });

  it("counts a product's leads without the rejected, the hidden and those found by engagement", async () => {
    await seedSignal(d1.client, "s_engaging", { kind: "engaging" });
    await seedSignal(d1.client, "s_engaging_own", { kind: "engaging_own" });
    await seedOwnLead("l_asking", { topSignalId: "s_1" });
    await seedOwnLead("l_without_signal", { status: "won" });
    await seedOwnLead("l_engaging", { topSignalId: "s_engaging" });
    await seedOwnLead("l_engaging_own", { topSignalId: "s_engaging_own" });
    await seedOwnLead("l_rejected", { status: "rejected", topSignalId: "s_1" });
    await seedOwnLead("l_hidden", { status: "hidden", topSignalId: "s_1" });
    await seedLead(d1.client, "l_other", { organizationId: "t_2", productId: "p_2" });

    await expect(leads().countWithoutEngagement("p_1")).resolves.toBe(2);
  });
});

describe("LeadRepository.deleteByProfileUrl on D1", () => {
  it("counts and deletes a person's leads by any key or by profile, and counts only the leads", async () => {
    await seedPerson(d1.client, "ada", { profileUrl: ADA });
    await seedPerson(d1.client, "bo");
    await seedOwnLead("l_key", { personKey: ADA });
    await seedOwnLead("l_handle", { personKey: "linkedin:ada" });
    await seedLead(
      d1.client,
      "l_person",
      { organizationId: "t_2", productId: "p_2" },
      { personId: "ada" },
    );
    await seedOwnLead("l_bo", { personId: "bo" });
    await seedOwnLead("l_unknown");
    await d1.client.leadEvent.createMany({
      data: [
        { organizationId: "t_1", leadId: "l_key", type: "created" },
        { organizationId: "t_1", leadId: "l_key", type: "ready" },
        { organizationId: "t_2", leadId: "l_person", type: "created" },
      ],
    });

    await expect(leads().countByProfileUrl(ADA)).resolves.toBe(2);
    await expect(leads().countByProfileUrl(ADA, ["linkedin:ada"])).resolves.toBe(3);
    await expect(leads().deleteByProfileUrl(ADA, ["linkedin:ada"])).resolves.toBe(3);

    const left = await d1.client.lead.findMany({ select: { id: true }, orderBy: { id: "asc" } });
    expect(idsOf(left)).toEqual(["l_bo", "l_unknown"]);
    await expect(leads().deleteByProfileUrl(ADA)).resolves.toBe(0);
  });
});

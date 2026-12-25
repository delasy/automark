import { type LeadStatus, prisma, repositories } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import fc from "fast-check";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recordOutcome, rejectLead, undoOutcome } from "../../src/engine/outcomes.js";
import { storeSignals } from "../../src/engine/signals.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import type { ToolResult } from "../../src/engine/tools/define-tool.js";
import { recordOutcomesTool } from "../../src/engine/tools/record-outcomes.tool.js";
import { env } from "../../src/env.js";
import { failNextSend, jobDelays, sentJobs } from "../helpers/cloudflare-workers.js";
import { seedLead, storedLead, written } from "../helpers/engine-leads.js";
import {
  deliverGradeJobs,
  newSignal,
  phraseQuery,
  resetEngine,
  seedSubscriber,
  type Subscriber,
} from "../helpers/engine-source.js";
import { installFetchRoutes } from "../helpers/fetch-routes.js";
import { answerGrades } from "../helpers/grader.js";

const FORWARD: readonly LeadStatus[] = ["contacted", "replied", "meeting", "won"];
const MESSAGES = { reply: written("Our reply"), direct: written("Our direct message") };
const READY = { status: "ready", channel: "reply", messages: MESSAGES } as const;
const ZERO_WIDTH_SPACE = "\u200B";

async function record({ organizationId }: Subscriber, ...outcomes: object[]): Promise<ToolResult> {
  return recordOutcomesTool.call({ organizationId, role: "owner", userId: "user-1" }, { outcomes });
}

async function eventsOf(leadId: string) {
  const events = await repositories.leadEvent.listByLeadId(leadId);
  return events.map(({ note, type }) => ({ note, type }));
}

function result(leadId: string, outcome: string, status: LeadStatus) {
  return { lead_id: leadId, result: outcome, lead_status: status };
}

function expectedSteps(outcomes: readonly LeadStatus[]) {
  let furthest = -1;
  let sinceRejection: LeadStatus[] = [];
  let status: LeadStatus = "ready";
  let wasRejected = false;

  return outcomes.map((outcome, index) => {
    const step = FORWARD.indexOf(outcome);
    const later = outcomes.slice(index + 1);
    const isTakenBack = sinceRejection.some((taken) => later.includes(taken));
    const isNew = outcome === "rejected" ? status !== "rejected" && !isTakenBack : step > furthest;

    if (isNew) {
      furthest = Math.max(furthest, step);
      status = outcome;
      wasRejected ||= outcome === "rejected";
      sinceRejection = wasRejected && outcome !== "rejected" ? [...sinceRejection, outcome] : [];
    }

    return { isNew, outcome, status };
  });
}

function overlapNextUpdate(otherCall: () => Promise<ToolResult>): void {
  const update = repositories.lead.updateIfOutcomeUnchanged.bind(repositories.lead);

  vi.spyOn(repositories.lead, "updateIfOutcomeUnchanged").mockImplementationOnce(
    async (...input) => {
      await otherCall();
      return update(...input);
    },
  );
}

beforeEach(resetEngine);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("record_outcomes on D1 (integration)", () => {
  it("moves each lead, keeps what was sent and gives every entry a result", async () => {
    const product = await seedSubscriber("acme");
    const rival = await seedSubscriber("rival");
    const unchanged = await seedLead(product, { lead: READY });
    const edited = await seedLead(product, { lead: READY });
    const answered = await seedLead(product, { lead: READY });
    const refused = await seedLead(product, { lead: READY });
    const foreign = await seedLead(rival, { lead: READY });

    const answer = await record(
      product,
      { lead_id: unchanged.id, outcome: "contacted" },
      { lead_id: foreign.id, outcome: "won", note: "Not ours" },
      {
        lead_id: edited.id,
        outcome: "contacted",
        channel: "email",
        sent_text: ` Our own words${ZERO_WIDTH_SPACE} `,
      },
      { lead_id: "unknown", outcome: "contacted" },
      { lead_id: answered.id, outcome: "replied", channel: "direct", note: "Wants a demo" },
      { lead_id: refused.id, outcome: "rejected", note: `${ZERO_WIDTH_SPACE}agency, not a buyer` },
      { lead_id: unchanged.id, outcome: "replied" },
    );

    expect(answer).toEqual({
      results: [
        result(unchanged.id, "recorded", "contacted"),
        { lead_id: foreign.id, result: "not_found" },
        result(edited.id, "recorded", "contacted"),
        { lead_id: "unknown", result: "not_found" },
        result(answered.id, "recorded", "replied"),
        result(refused.id, "recorded", "rejected"),
        result(unchanged.id, "recorded", "replied"),
      ],
      next_step: expect.stringMatching(
        /^Tell the founder what was recorded\. Name the leads.*exist\.$/,
      ),
    });
    await expect(storedLead(unchanged.id)).resolves.toMatchObject({
      status: "replied",
      sentChannel: "reply",
      sentText: "Our reply",
    });
    await expect(storedLead(edited.id)).resolves.toMatchObject({
      status: "contacted",
      sentChannel: "email",
      sentText: "Our own words",
    });
    await expect(storedLead(answered.id)).resolves.toMatchObject({
      status: "replied",
      sentChannel: "direct",
      sentText: "Our direct message",
    });
    await expect(storedLead(refused.id)).resolves.toMatchObject({
      status: "rejected",
      rejectionReason: "agency, not a buyer",
      sentChannel: null,
      sentText: null,
    });
    await expect(storedLead(foreign.id)).resolves.toEqual(foreign);
    await expect(eventsOf(unchanged.id)).resolves.toEqual([
      { type: "contacted", note: null },
      { type: "replied", note: null },
    ]);
    await expect(eventsOf(answered.id)).resolves.toEqual([
      { type: "replied", note: "Wants a demo" },
    ]);
    await expect(eventsOf(refused.id)).resolves.toEqual([
      { type: "rejected", note: "agency, not a buyer" },
    ]);
    await expect(eventsOf(foreign.id)).resolves.toEqual([]);
  });

  it("records what the founder says about a hidden lead", async () => {
    const product = await seedSubscriber("acme");
    const written = await seedLead(product, { lead: { status: "hidden" } });
    const refused = await seedLead(product, { lead: { status: "hidden" } });

    const answer = await record(
      product,
      { lead_id: written.id, outcome: "contacted" },
      { lead_id: refused.id, outcome: "rejected", note: "agency" },
    );

    expect(answer.results).toEqual([
      result(written.id, "recorded", "contacted"),
      result(refused.id, "recorded", "rejected"),
    ]);
  });

  it("moves a lead only by news, and changes nothing when the call is sent again", async () => {
    const product = await seedSubscriber("acme");
    const calls = fc.array(fc.constantFrom<LeadStatus>(...FORWARD, "rejected"), {
      minLength: 1,
      maxLength: 6,
    });

    await fc.assert(
      fc.asyncProperty(calls, async (outcomes) => {
        const { id } = await seedLead(product, { lead: READY });
        const entries = outcomes.map((outcome, index) => ({
          lead_id: id,
          outcome,
          note: `Note ${String(index)}`,
        }));
        const steps = expectedSteps(outcomes);

        const first = await record(product, ...entries);
        const lead = await storedLead(id);
        const events = await eventsOf(id);
        const again = await record(product, ...entries);

        expect(first.results).toEqual(
          steps.map(({ isNew, status }) =>
            result(id, isNew ? "recorded" : "already_recorded", status),
          ),
        );
        expect(events.map(({ type }) => type)).toEqual(
          steps.filter(({ isNew }) => isNew).map(({ outcome }) => outcome),
        );
        expect(again.results).toEqual(
          outcomes.map(() => result(id, "already_recorded", lead.status)),
        );
        await expect(storedLead(id)).resolves.toEqual(lead);
        await expect(eventsOf(id)).resolves.toEqual(events);
      }),
      { numRuns: 25 },
    );
  }, 60_000);

  it("has a lead as it was before when its rejection is undone, whatever happened to it", async () => {
    const product = await seedSubscriber("acme");
    const history = fc.array(fc.constantFrom<LeadStatus>(...FORWARD, "rejected"), {
      maxLength: 4,
    });

    await fc.assert(
      fc.asyncProperty(history, async (outcomes) => {
        const { id } = await seedLead(product, { lead: READY });
        for (const outcome of outcomes) {
          await record(product, { lead_id: id, outcome, note: "Noted" });
        }
        const before = await storedLead(id);
        fc.pre(before.status !== "rejected");
        const events = await repositories.leadEvent.listByLeadId(id);

        await rejectLead(product.organizationId, id, "wrong_role");
        await undoOutcome(product.organizationId, id, "rejected");

        const { statusChangedAt: _changed, updatedAt: _updated, ...lead } = before;
        await expect(storedLead(id)).resolves.toMatchObject(lead);
        await expect(repositories.leadEvent.listByLeadId(id)).resolves.toEqual(events);
      }),
      { numRuns: 25 },
    );
  }, 60_000);

  it("puts a lead without a message back in preparation when its rejection is undone", async () => {
    const product = await seedSubscriber("acme");
    const { id: leadId } = await seedLead(product, { lead: { status: "new" } });
    const { organizationId } = product;
    await repositories.leadEvent.append({ leadId, organizationId, type: "ready" });

    await rejectLead(organizationId, leadId, null);
    await undoOutcome(organizationId, leadId, "rejected");

    await expect(storedLead(leadId)).resolves.toMatchObject({ status: "new", messages: {} });
    expect(sentJobs).toContainEqual({ type: "lead.enrich", leadId, isRepeat: true });
  });

  it("finishes an undo that stopped halfway, and undoes once when two overlap", async () => {
    const product = await seedSubscriber("acme");
    const { id } = await seedLead(product, { lead: READY });
    const undo = async () => undoOutcome(product.organizationId, id, "rejected");
    await record(
      product,
      { lead_id: id, outcome: "contacted" },
      { lead_id: id, outcome: "rejected", note: "No answer" },
    );
    vi.spyOn(repositories.lead, "updateIfOutcomeUnchanged").mockRejectedValueOnce(
      new Error("D1 lost"),
    );

    await expect(undo()).rejects.toThrow("D1 lost");
    await Promise.all([undo(), undo()]);

    await expect(storedLead(id)).resolves.toMatchObject({
      rejectionReason: null,
      status: "contacted",
    });
    await expect(eventsOf(id)).resolves.toEqual([{ type: "contacted", note: null }]);
  });

  it.each([
    { note: "Too small", rejectionReason: "Too small" },
    { note: undefined, rejectionReason: null },
  ])(
    "goes back to a rejection with the note $note when the message sent after it is taken back",
    async ({ note, rejectionReason }) => {
      const product = await seedSubscriber("acme");
      const { id } = await seedLead(product, { lead: READY });
      await record(
        product,
        { lead_id: id, outcome: "rejected", note },
        { lead_id: id, outcome: "contacted" },
      );

      await undoOutcome(product.organizationId, id, "contacted");

      await expect(storedLead(id)).resolves.toMatchObject({
        rejectionReason,
        sentChannel: null,
        sentText: null,
        status: "rejected",
      });
    },
  );

  it("keeps an earlier rejection and what was sent when two undos of a later one overlap", async () => {
    const product = await seedSubscriber("acme");
    const { id } = await seedLead(product, {
      lead: { ...READY, sentChannel: "reply", sentText: "Our reply", status: "rejected" },
    });
    const history = [
      { note: "Too small", type: "rejected" },
      { note: null, type: "contacted" },
      { note: "No answer", type: "rejected" },
    ] as const;

    for (const [index, event] of history.entries()) {
      await repositories.leadEvent.append({
        ...event,
        createdAt: new Date(Date.now() - (history.length - index) * time.ONE_DAY),
        leadId: id,
        organizationId: product.organizationId,
      });
    }

    const undo = async () => undoOutcome(product.organizationId, id, "rejected");
    await Promise.all([undo(), undo()]);

    await expect(eventsOf(id)).resolves.toEqual(history.slice(0, 2));
    await expect(storedLead(id)).resolves.toMatchObject({
      sentChannel: "reply",
      sentText: "Our reply",
      status: "contacted",
    });
  });

  it("queues what follows on the next try when the queue refused it", async () => {
    const product = await seedSubscriber("acme");
    const undone = await seedLead(product, { lead: { status: "rejected" } });
    const contacted = await seedLead(product, { lead: { ...READY, status: "rejected" } });
    const refusal = new Error("Queue is down");
    const undo = async () => undoOutcome(product.organizationId, undone.id, "rejected");
    const contact = async () =>
      recordOutcome(product.organizationId, { leadId: contacted.id, outcome: "contacted" });

    for (const run of [undo, contact]) {
      failNextSend(refusal);
      await expect(run()).rejects.toThrow(refusal);
      await run();
    }

    expect(sentJobs).toEqual([
      { type: "rejection.changed", leadId: undone.id },
      { type: "lead.enrich", leadId: undone.id },
      { type: "rejection.changed", leadId: contacted.id },
    ]);
    expect(sentJobs.map((job) => jobDelays.get(job))).toEqual([10, 10, 10]);
    await expect(storedLead(undone.id)).resolves.toMatchObject({ status: "new" });
    await expect(eventsOf(contacted.id)).resolves.toEqual([{ type: "contacted", note: null }]);
  });

  it("fails instead of claiming an undo it could not store in 3 tries", async () => {
    const product = await seedSubscriber("acme");
    const { id } = await seedLead(product, { lead: { ...READY, status: "rejected" } });
    const update = vi.spyOn(repositories.lead, "updateIfOutcomeUnchanged").mockResolvedValue(false);

    await expect(undoOutcome(product.organizationId, id, "rejected")).rejects.toThrow(id);

    expect(update).toHaveBeenCalledTimes(3);
  });

  it("fills in only what is missing from a late report", async () => {
    const product = await seedSubscriber("acme");
    const statusChangedAt = new Date(Date.now() - time.ONE_DAY);
    const bare = await seedLead(product, { lead: { status: "replied", statusChangedAt } });
    const sent = { sentChannel: "reply", sentText: "Sent first" } as const;
    const known = await seedLead(product, {
      lead: { ...READY, ...sent, status: "won", statusChangedAt },
    });
    const late = {
      outcome: "contacted",
      channel: "direct",
      sent_text: "Sent by hand",
      note: "Forgot to say",
    };

    const answer = await record(
      product,
      { ...late, lead_id: bare.id },
      { ...late, lead_id: known.id },
    );

    expect(answer.results).toEqual([
      result(bare.id, "already_recorded", "replied"),
      result(known.id, "already_recorded", "won"),
    ]);
    await expect(storedLead(bare.id)).resolves.toMatchObject({
      status: "replied",
      statusChangedAt,
      rejectionReason: null,
      sentChannel: "direct",
      sentText: "Sent by hand",
    });
    await expect(storedLead(known.id)).resolves.toEqual(known);
    await expect(eventsOf(bare.id)).resolves.toEqual([]);
  });

  it("records a lead without a message for the channel as sent without a text", async () => {
    const product = await seedSubscriber("acme");
    const unwritten = await seedLead(product);
    const byEmail = await seedLead(product, { lead: READY });

    await record(
      product,
      { lead_id: unwritten.id, outcome: "contacted" },
      { lead_id: byEmail.id, outcome: "contacted", channel: "email" },
    );

    await expect(storedLead(unwritten.id)).resolves.toMatchObject({
      status: "contacted",
      sentChannel: null,
      sentText: null,
    });
    await expect(storedLead(byEmail.id)).resolves.toMatchObject({
      sentChannel: "email",
      sentText: null,
    });
  });

  it("asks for the reason of a rejection and takes it later", async () => {
    const product = await seedSubscriber("acme");
    const lead = await seedLead(product, { lead: READY });
    const rejected = { lead_id: lead.id, outcome: "rejected" };
    const asksForReason = expect.stringMatching(/Ask the founder why.*`reason`.*`note`/);

    const first = await record(product, { ...rejected, note: ZERO_WIDTH_SPACE });
    const { statusChangedAt } = await storedLead(lead.id);
    const again = await record(product, rejected);
    const withReason = await record(product, {
      ...rejected,
      channel: "direct",
      note: "agency, not a buyer",
    });
    const last = await record(product, { ...rejected, note: "Another reason" });

    expect(first).toEqual({
      results: [result(lead.id, "recorded", "rejected")],
      next_step: asksForReason,
    });
    expect(again).toEqual({
      results: [result(lead.id, "already_recorded", "rejected")],
      next_step: asksForReason,
    });
    expect(withReason).toEqual({
      results: [result(lead.id, "already_recorded", "rejected")],
      next_step: "Tell the founder what was recorded.",
    });
    expect(last).toEqual(withReason);
    await expect(eventsOf(lead.id)).resolves.toEqual([{ type: "rejected", note: null }]);
    await expect(storedLead(lead.id)).resolves.toMatchObject({
      rejectionReason: "agency, not a buyer",
      sentChannel: "direct",
      statusChangedAt,
    });
  });

  it("takes one of the three reasons instead of a note, and keeps the first one", async () => {
    const product = await seedSubscriber("acme");
    const { id } = await seedLead(product, { lead: READY });
    const late = await seedLead(product, { lead: { ...READY, status: "rejected" } });
    const rejected = { outcome: "rejected", reason: "wrong_role" };

    const answer = await record(
      product,
      { ...rejected, lead_id: id },
      { ...rejected, lead_id: late.id },
      { ...rejected, lead_id: id, reason: "wrong_location" },
    );

    expect(answer.next_step).toBe("Tell the founder what was recorded.");
    await expect(storedLead(id)).resolves.toMatchObject({ rejectionCode: "wrong_role" });
    await expect(storedLead(late.id)).resolves.toMatchObject({ rejectionCode: "wrong_role" });
    await expect(
      record(product, { ...rejected, lead_id: id, reason: "too_expensive" }),
    ).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("hands the reason of a rejection to the next grading call, latest rejection first", async () => {
    env.OPENROUTER_API_KEY = "openrouter-test-key";
    installFetchRoutes();
    const requests = answerGrades();
    const now = new Date();
    const product = await seedSubscriber("acme");
    await seedLead(product, {
      lead: {
        status: "rejected",
        rejectionReason: "Too small",
        statusChangedAt: new Date(now.getTime() - time.ONE_DAY),
      },
      signal: { text: "Invented studio post" },
    });
    const lead = await seedLead(product, { lead: READY, signal: { text: "Invented agency post" } });
    const { query } = await subscribeProduct(phraseQuery(product, "late invoices"), now);

    await record(product, { lead_id: lead.id, outcome: "rejected", note: "agency, not a buyer" });
    await storeSignals(query, [newSignal("next")], now);
    await deliverGradeJobs();

    expect(requests.map(({ user }) => user.rejected)).toEqual([
      ["agency, not a buyer", "Too small"],
    ]);
  });

  it("takes a rejection back, and keeps what was sent when a contacted lead is rejected", async () => {
    const product = await seedSubscriber("acme");
    const mistaken = await seedLead(product, {
      lead: { ...READY, status: "rejected", rejectionReason: "Wrong lead" },
    });
    const { id } = await seedLead(product, { lead: READY });

    const answer = await record(
      product,
      { lead_id: mistaken.id, outcome: "contacted" },
      { lead_id: id, outcome: "contacted", sent_text: "Sent first" },
      { lead_id: id, outcome: "rejected", channel: "email", sent_text: "Sent later", note: "No" },
    );

    expect(answer.next_step).toBe("Tell the founder what was recorded.");
    await expect(storedLead(mistaken.id)).resolves.toMatchObject({
      status: "contacted",
      rejectionReason: null,
      sentText: "Our reply",
    });
    await expect(storedLead(id)).resolves.toMatchObject({
      status: "rejected",
      rejectionReason: "No",
      sentChannel: "reply",
      sentText: "Sent first",
    });
  });

  it("keeps a rejection when an earlier outcome is sent again or reported late", async () => {
    const product = await seedSubscriber("acme");
    const { id } = await seedLead(product, { lead: { ...READY, channel: null } });
    const jumped = await seedLead(product, { lead: READY });
    const call = [
      { lead_id: id, outcome: "contacted", note: "Sent on Reddit" },
      { lead_id: id, outcome: "rejected" },
    ];
    await record(
      product,
      ...call,
      { lead_id: jumped.id, outcome: "replied" },
      { lead_id: jumped.id, outcome: "rejected", note: "No budget" },
    );
    const [lead, jumpedLead] = [await storedLead(id), await storedLead(jumped.id)];
    const late = { outcome: "contacted", channel: "direct", sent_text: "Sent by hand" };

    const again = await record(product, ...call);
    await expect(storedLead(id)).resolves.toEqual(lead);
    const reportedLate = await record(
      product,
      { ...late, lead_id: id, note: "Forgot to say" },
      { ...late, lead_id: jumped.id },
    );

    expect(again).toEqual({
      results: call.map(() => result(id, "already_recorded", "rejected")),
      next_step: expect.stringContaining("Ask the founder why"),
    });
    expect(reportedLate.results).toEqual([
      result(id, "already_recorded", "rejected"),
      result(jumped.id, "already_recorded", "rejected"),
    ]);
    await expect(storedLead(id)).resolves.toMatchObject({
      status: "rejected",
      statusChangedAt: lead.statusChangedAt,
      rejectionReason: null,
      sentChannel: "direct",
      sentText: "Sent by hand",
    });
    await expect(storedLead(jumped.id)).resolves.toEqual(jumpedLead);
    await expect(eventsOf(id)).resolves.toEqual([
      { type: "contacted", note: "Sent on Reddit" },
      { type: "rejected", note: null },
    ]);
  });

  it("does not reject a lead again when a call that took its rejection back is sent again", async () => {
    const product = await seedSubscriber("acme");
    const { id } = await seedLead(product, { lead: READY });
    const call = [
      { lead_id: id, outcome: "rejected", note: "Wrong lead" },
      { lead_id: id, outcome: "replied" },
    ];
    await record(product, ...call);

    const again = await record(product, ...call);

    expect(again.results).toEqual(call.map(() => result(id, "already_recorded", "replied")));
    await expect(storedLead(id)).resolves.toMatchObject({
      status: "replied",
      rejectionReason: null,
    });
    await expect(eventsOf(id)).resolves.toEqual([
      { type: "rejected", note: "Wrong lead" },
      { type: "replied", note: null },
    ]);
  });

  it("records a first reply after a rejection", async () => {
    const product = await seedSubscriber("acme");
    const { id } = await seedLead(product, { lead: READY });
    await record(
      product,
      { lead_id: id, outcome: "contacted" },
      { lead_id: id, outcome: "rejected", note: "No answer" },
    );

    const answer = await record(product, { lead_id: id, outcome: "replied" });

    expect(answer.results).toEqual([result(id, "recorded", "replied")]);
    await expect(storedLead(id)).resolves.toMatchObject({
      status: "replied",
      rejectionReason: null,
    });
  });

  it("records an outcome once when two calls overlap", async () => {
    const product = await seedSubscriber("acme");
    const { id } = await seedLead(product, { lead: READY });
    const entry = { lead_id: id, outcome: "contacted" };
    overlapNextUpdate(async () => record(product, entry));

    const answer = await record(product, entry);

    expect(answer.results).toEqual([result(id, "already_recorded", "contacted")]);
    await expect(eventsOf(id)).resolves.toEqual([{ type: "contacted", note: null }]);
  });

  it("keeps the text an overlapping call stored", async () => {
    const product = await seedSubscriber("acme");
    const { id } = await seedLead(product, { lead: READY });
    overlapNextUpdate(async () =>
      record(product, {
        lead_id: id,
        outcome: "contacted",
        channel: "email",
        sent_text: "Our own words",
      }),
    );

    const answer = await record(product, { lead_id: id, outcome: "replied" });

    expect(answer.results).toEqual([result(id, "recorded", "replied")]);
    await expect(storedLead(id)).resolves.toMatchObject({
      status: "replied",
      sentChannel: "email",
      sentText: "Our own words",
    });
    await expect(eventsOf(id)).resolves.toEqual([
      { type: "contacted", note: null },
      { type: "replied", note: null },
    ]);
  });

  it.each([
    {
      call: "a repeated one",
      seed: {},
      entry: { outcome: "contacted", channel: "direct", sent_text: "Second" },
      expected: "already_recorded",
      status: "contacted",
    },
    {
      call: "the next step",
      seed: { channel: "reply", messages: MESSAGES },
      entry: { outcome: "replied" },
      expected: "recorded",
      status: "replied",
    },
  ] as const)(
    "keeps the channel and text an overlapping call filled in before $call",
    async ({ entry, expected, seed, status }) => {
      const product = await seedSubscriber("acme");
      const { id } = await seedLead(product, { lead: { ...seed, status: "contacted" } });
      overlapNextUpdate(async () =>
        record(product, {
          lead_id: id,
          outcome: "contacted",
          channel: "email",
          sent_text: "First",
        }),
      );

      const answer = await record(product, { ...entry, lead_id: id });

      expect(answer.results).toEqual([result(id, expected, status)]);
      await expect(storedLead(id)).resolves.toMatchObject({
        status,
        sentChannel: "email",
        sentText: "First",
      });
    },
  );

  it("fails instead of claiming an outcome it could not store in 3 tries", async () => {
    const product = await seedSubscriber("acme");
    const { id } = await seedLead(product, { lead: READY });
    const update = vi.spyOn(repositories.lead, "updateIfOutcomeUnchanged").mockResolvedValue(false);

    await expect(record(product, { lead_id: id, outcome: "won" })).rejects.toThrow(id);

    expect(update).toHaveBeenCalledTimes(3);
    await expect(eventsOf(id)).resolves.toEqual([]);
  });

  it("takes 50 outcomes, and refuses more without recording any", async () => {
    const product = await seedSubscriber("acme");
    const { id } = await seedLead(product, { lead: READY });
    const unknown = Array.from({ length: 49 }, () => ({ lead_id: "unknown", outcome: "won" }));
    const entries = [...unknown, { lead_id: id, outcome: "contacted" }];

    await expect(
      record(product, { lead_id: "unknown", outcome: "won" }, ...entries),
    ).rejects.toMatchObject({ code: "invalid_input" });
    await expect(storedLead(id)).resolves.toMatchObject({ status: "ready" });

    const { next_step: nextStep, results } = await record(product, ...entries);
    expect(results).toHaveLength(50);
    expect(nextStep).toContain("Name the leads that were not found");
    await expect(storedLead(id)).resolves.toMatchObject({ status: "contacted" });
  });
});

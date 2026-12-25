import { httpStatus } from "@huglead/shared/constants";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolResult } from "../../src/engine/tools/define-tool.js";
import { failNextSend, sentJobs, env as workerEnv } from "../helpers/cloudflare-workers.js";
import type { LeadSeed } from "../helpers/engine-leads.js";
import type { Subscriber } from "../helpers/engine-source.js";
import { installFetchRoutes, routeFetch } from "../helpers/fetch-routes.js";
import { fails, serveWriter, writes } from "../helpers/lead-writer.js";
import { COMPLETIONS_URL } from "../helpers/openrouter.js";

const { OPENROUTER_KEY, mockReportError, mockReportMessage } = vi.hoisted(() => {
  const key = "openrouter-test-key";
  process.env.OPENROUTER_API_KEY = key;

  return { OPENROUTER_KEY: key, mockReportError: vi.fn(), mockReportMessage: vi.fn() };
});

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
  reportMessage: mockReportMessage,
}));

const { prisma, repositories } = await import("@huglead/db");
const { claimOnce } = await import("../../src/lib/claims.js");
const { env } = await import("../../src/env.js");
const { getTemplatesTool } = await import("../../src/engine/tools/get-templates.tool.js");
const { updateTemplateTool } = await import("../../src/engine/tools/update-template.tool.js");
const { resetEngine, seedSubscriber } = await import("../helpers/engine-source.js");
const { deliverDraft, seedLead, seedTemplates, storedLead, TEMPLATES, written } =
  await import("../helpers/engine-leads.js");

const NEW_TEXT = "{signal}? {offer}. A yes is enough.";
const NEW_REPLY = "Chasing invoices again? We remind late payers. A yes is enough.";
const OLD_MESSAGES = { reply: written("Old reply"), direct: written("Old direct") };
const READY = { status: "ready", channel: "reply", messages: OLD_MESSAGES } as const;
const NOT_FOUND = { code: "not_found", message: expect.stringContaining("get_product") };

async function getTemplates(
  { organizationId }: Subscriber,
  input: object = {},
): Promise<ToolResult> {
  return getTemplatesTool.call({ organizationId, role: "owner", userId: "user-1" }, input);
}

async function updateTemplate(
  { id, organizationId }: Subscriber,
  input: object = { text: NEW_TEXT },
): Promise<ToolResult> {
  return updateTemplateTool.call(
    { organizationId, role: "owner", userId: "user-1" },
    { product_id: id, channel: "reply", ...input },
  );
}

async function seedProduct(): Promise<Subscriber> {
  const product = await seedSubscriber("acme");
  await seedTemplates(product);

  return product;
}

async function seedReadyLead(product: Subscriber, topScore: number, seed: LeadSeed = {}) {
  return seedLead(product, { ...seed, lead: { ...READY, topScore, ...seed.lead } });
}

async function replyTemplateOf({ id }: Subscriber) {
  const templates = await repositories.messageTemplate.listByProductId(id);
  return templates.find(({ channel }) => channel === "reply");
}

async function changeReplyTemplate({ id: productId }: Subscriber, version: number): Promise<void> {
  await repositories.messageTemplate.updateIfVersion({
    channel: "reply",
    instructions: "Changed meanwhile.",
    productId,
    text: TEMPLATES.reply.text,
    version,
  });
}

function draftJobs(...leadIds: string[]) {
  return leadIds.map((leadId) => ({ type: "lead.draft", leadId }));
}

function writesReply(text: string) {
  return writes([{ channel: "reply", text }]);
}

beforeEach(async () => {
  env.OPENROUTER_API_KEY = OPENROUTER_KEY;
  mockReportError.mockClear();
  mockReportMessage.mockClear();
  installFetchRoutes();
  await resetEngine();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("get_templates on D1 (integration)", () => {
  it("gives the product's templates in order, the placeholders and the limits", async () => {
    const product = await seedProduct();
    await changeReplyTemplate(product, 1);
    await seedTemplates(await seedSubscriber("rival"));
    const template = (channel: "direct" | "email") => ({
      channel,
      ...TEMPLATES[channel],
      version: 1,
      in_use: false,
    });

    await expect(getTemplates(product)).resolves.toEqual({
      status: "found",
      products: [
        {
          product_id: product.id,
          name: "acme",
          own_template: null,
          templates: [
            {
              channel: "reply",
              text: TEMPLATES.reply.text,
              instructions: "Changed meanwhile.",
              version: 2,
              in_use: true,
            },
            template("direct"),
            template("email"),
          ],
        },
      ],
      placeholders: {
        first_name: expect.any(String),
        signal: expect.any(String),
        offer: expect.any(String),
      },
      limits: { text: { reply: 1000, direct: 1000, email: 2000 }, instructions: 1000 },
      next_step: expect.stringMatching(
        /^Show the founder the template.*update_template\..*`in_use` is false/,
      ),
    });
  });

  it("says that a product without templates is still being read", async () => {
    const product = await seedSubscriber("acme");

    const answer = await getTemplates(product);

    expect(answer.products).toEqual([
      { product_id: product.id, name: "acme", own_template: null, templates: [] },
    ]);
    expect(answer.next_step).toMatch(/still being read.*get_product/);
    expect(answer.next_step).not.toContain("update_template");
  });

  it("asks for a website without a product, and does not find another organization's", async () => {
    const product = await seedProduct();
    const bare = await seedSubscriber("bare");
    await prisma.product.delete({ where: { id: bare.id } });

    await expect(getTemplates(bare)).resolves.toEqual({
      status: "no_product",
      next_step: expect.stringContaining("set_product"),
    });
    await expect(getTemplates(bare, { product_id: product.id })).rejects.toMatchObject(NOT_FOUND);
    await expect(getTemplates(bare, { product_id: "unknown" })).rejects.toMatchObject(NOT_FOUND);
  });
});

describe("update_template on D1 (integration)", () => {
  it("changes the field given, previews the best lead and rewrites only what is not sent", async () => {
    const product = await seedProduct();
    const best = await seedReadyLead(product, 91);
    const second = await seedReadyLead(product, 85);
    const reachedMeanwhile = await seedReadyLead(product, 80);
    const settled = [
      await seedReadyLead(product, 99, { lead: { status: "contacted", sentText: "Sent as is" } }),
      await seedReadyLead(product, 98, { lead: { status: "rejected" } }),
    ];
    await seedLead(product);
    const send = vi.spyOn(workerEnv.JOBS, "send");
    const calls = serveWriter(writesReply(NEW_REPLY), writesReply("Late payers? A yes is enough."));

    await expect(updateTemplate(product, { instructions: "Dry humor." })).resolves.toEqual({
      status: "updated",
      product_id: product.id,
      template: {
        channel: "reply",
        text: "",
        instructions: "Dry humor.",
        version: 2,
        in_use: true,
      },
      preview: {
        lead_id: best.id,
        channel: "reply",
        send_to: best.topSignal?.url,
        subject: null,
        text: NEW_REPLY,
      },
      rewriting: 2,
      next_step: expect.stringContaining("Show the founder the preview."),
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.input.channels).toMatchObject([
      { channel: "reply", template: null, instructions: "Dry humor.", max_length: 1000 },
    ]);
    await expect(replyTemplateOf(product)).resolves.toMatchObject({
      text: "",
      instructions: "Dry humor.",
      version: 2,
    });
    await expect(storedLead(best.id)).resolves.toMatchObject({
      messages: { reply: written(NEW_REPLY, null, 2), direct: OLD_MESSAGES.direct },
    });
    expect(sentJobs).toHaveLength(3);
    expect(sentJobs).toEqual(
      expect.arrayContaining(draftJobs(second.id, reachedMeanwhile.id, best.id)),
    );
    expect(send).toHaveBeenCalledExactlyOnceWith(draftJobs(best.id)[0], { delaySeconds: 60 });

    await repositories.lead.update(reachedMeanwhile.id, { status: "contacted" });

    for (const { id } of [second, reachedMeanwhile, best, ...settled]) {
      await expect(deliverDraft(id)).resolves.toBe("acknowledged");
    }

    expect(calls).toHaveLength(2);
    await expect(storedLead(second.id)).resolves.toMatchObject({
      status: "ready",
      messages: {
        reply: written("Late payers? A yes is enough.", null, 2),
        direct: OLD_MESSAGES.direct,
      },
    });
    await expect(storedLead(reachedMeanwhile.id)).resolves.toMatchObject({
      messages: OLD_MESSAGES,
    });

    for (const lead of settled) {
      await expect(storedLead(lead.id)).resolves.toEqual(lead);
    }
  });

  it("keeps both messages when two templates change at the same time", async () => {
    const product = await seedProduct();
    const lead = await seedReadyLead(product, 90);
    const direct = "Hi, still chasing invoices? A yes is enough.";
    serveWriter(
      async () => {
        await updateTemplate(product, { channel: "direct", text: NEW_TEXT });
        return writesReply(NEW_REPLY)();
      },
      writes([
        { channel: "reply", text: "Late payers? A yes is enough." },
        { channel: "direct", text: direct },
      ]),
    );

    await updateTemplate(product);

    await expect(storedLead(lead.id)).resolves.toMatchObject({
      status: "ready",
      channel: "reply",
      messages: {
        reply: written("Late payers? A yes is enough.", null, 2),
        direct: written(direct, null, 2),
      },
    });
  });

  it("puts the suggested template in use when the founder wants it as it is", async () => {
    const product = await seedProduct();
    await seedReadyLead(product, 90);
    const calls = serveWriter(writesReply(NEW_REPLY));

    await expect(updateTemplate(product, TEMPLATES.reply)).resolves.toMatchObject({
      template: { ...TEMPLATES.reply, version: 2, in_use: true },
      preview: { text: NEW_REPLY },
    });
    expect(calls[0]?.input.channels).toMatchObject([
      { template: TEMPLATES.reply.text, instructions: TEMPLATES.reply.instructions },
    ]);
  });

  it("writes freely again once the founder clears the only thing they set", async () => {
    const product = await seedProduct();
    await seedReadyLead(product, 90);
    const calls = serveWriter(writesReply(NEW_REPLY), writesReply(NEW_REPLY));
    await expect(updateTemplate(product, { instructions: "" })).resolves.toMatchObject({
      template: { ...TEMPLATES.reply, version: 1, in_use: false },
    });
    expect(calls).toEqual([]);

    await updateTemplate(product, { instructions: "Dry humor." });
    await expect(updateTemplate(product, { instructions: "" })).resolves.toMatchObject({
      template: { text: "", instructions: "", version: 3, in_use: false },
    });

    expect(calls[1]?.input.channels).toMatchObject([
      { template: null, instructions: null, max_length: 400 },
    ]);
  });

  it("previews the best lead the channel can reach", async () => {
    const product = await seedProduct();
    await seedReadyLead(product, 95);
    const reachable = await seedReadyLead(product, 75, {
      lead: { messages: { ...OLD_MESSAGES, email: written("Old email", "Old") } },
      person: { email: "robin@orbit.example" },
    });
    serveWriter(writes([{ channel: "email", subject: "Late payers", text: "Hi Robin" }]));

    await expect(
      updateTemplate(product, { channel: "email", text: NEW_TEXT, instructions: "" }),
    ).resolves.toMatchObject({
      template: { channel: "email", text: NEW_TEXT, instructions: "", version: 2 },
      preview: {
        lead_id: reachable.id,
        channel: "email",
        send_to: "robin@orbit.example",
        subject: "Late payers",
        text: "Hi Robin",
      },
      rewriting: 1,
    });
  });

  it("saves the template for the next leads when there is none to preview", async () => {
    const product = await seedProduct();
    await seedLead(product);

    await expect(updateTemplate(product)).resolves.toEqual({
      status: "updated",
      product_id: product.id,
      template: { channel: "reply", text: NEW_TEXT, instructions: "", version: 2, in_use: true },
      preview: null,
      rewriting: 0,
      next_step: expect.stringContaining("next leads"),
    });
    expect(sentJobs).toEqual([]);
  });

  it("lets a link of the template into a message, and no other", async () => {
    const product = await seedProduct();
    const best = await seedReadyLead(product, 90);
    const second = await seedReadyLead(product, 80);
    const withLink = "Late payers? Our tool is at acme.example/demo.";
    const foreignLink = writesReply("Late payers? See evil.example first.");
    serveWriter(
      writes([{ channel: "reply", text: withLink, disclosure: "Our tool" }]),
      foreignLink,
      foreignLink,
    );

    await expect(
      updateTemplate(product, { text: "{signal}? See acme.example/demo first." }),
    ).resolves.toMatchObject({ preview: { lead_id: best.id, text: withLink } });
    await deliverDraft(second.id);

    await expect(storedLead(second.id)).resolves.toMatchObject({ messages: OLD_MESSAGES });
  });

  it("answers in time when the model is slow, and the job writes the message later", async () => {
    const product = await seedProduct();
    const lead = await seedReadyLead(product, 90);
    const timeout = new DOMException("Timed out", "TimeoutError");
    const deadline = vi
      .spyOn(AbortSignal, "timeout")
      .mockReturnValueOnce(AbortSignal.abort(timeout));
    routeFetch(COMPLETIONS_URL, async ({ signal }) => {
      signal.throwIfAborted();
      return writesReply("Too late")();
    });

    await expect(updateTemplate(product)).resolves.toEqual({
      status: "working",
      check_again_in_seconds: 60,
      product_id: product.id,
      template: { channel: "reply", text: NEW_TEXT, instructions: "", version: 2, in_use: true },
      preview: null,
      preview_lead_id: lead.id,
      rewriting: 0,
      next_step: expect.stringContaining("get_lead"),
    });

    expect(deadline).toHaveBeenCalledExactlyOnceWith(15_000);
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "unreachable" }),
      { extra: { leadId: lead.id, productId: product.id } },
    );
    await expect(replyTemplateOf(product)).resolves.toMatchObject({ text: NEW_TEXT, version: 2 });
    await expect(storedLead(lead.id)).resolves.toEqual(lead);
    expect(sentJobs).toEqual(draftJobs(lead.id));

    serveWriter(writesReply(NEW_REPLY));
    await deliverDraft(lead.id);
    await expect(storedLead(lead.id)).resolves.toMatchObject({
      messages: { reply: written(NEW_REPLY, null, 2) },
    });
  });

  it("leaves a failed preview to the job, without using up its retry", async () => {
    const product = await seedProduct();
    const lead = await seedReadyLead(product, 90);
    serveWriter(fails(httpStatus.SERVICE_UNAVAILABLE), fails(httpStatus.SERVICE_UNAVAILABLE));

    await expect(updateTemplate(product)).resolves.toMatchObject({
      status: "working",
      preview: null,
      preview_lead_id: lead.id,
    });
    await expect(deliverDraft(lead.id)).resolves.toEqual({ retryAfterSeconds: 30 });
  });

  it("leaves the preview to the job when every writer is busy", async () => {
    const product = await seedProduct();
    const lead = await seedReadyLead(product, 90);
    const calls = serveWriter();
    const places = Array.from({ length: 8 }, (_, index) => `engine:writer:${String(index + 1)}`);
    await Promise.all(places.map((place) => claimOnce(place, 60_000)));

    await expect(updateTemplate(product)).resolves.toMatchObject({
      status: "working",
      preview_lead_id: lead.id,
    });

    expect(calls).toEqual([]);
    expect(sentJobs).toEqual(draftJobs(lead.id));
  });

  it("leaves a refused preview to the job, and reports nothing", async () => {
    const product = await seedProduct();
    const lead = await seedReadyLead(product, 90);
    const calls = serveWriter(writesReply("See evil.example"));

    await expect(updateTemplate(product)).resolves.toMatchObject({
      status: "working",
      preview_lead_id: lead.id,
    });

    expect(calls).toHaveLength(1);
    await expect(storedLead(lead.id)).resolves.toEqual(lead);
    expect(mockReportError).not.toHaveBeenCalled();
    expect(mockReportMessage).not.toHaveBeenCalled();
  });

  it("reports a missing key once, and still saves the template", async () => {
    const product = await seedProduct();
    await seedReadyLead(product, 90, { lead: { messages: {}, channel: null } });
    env.OPENROUTER_API_KEY = undefined;

    await expect(updateTemplate(product)).resolves.toMatchObject({ status: "working" });
    await expect(updateTemplate(product, { text: "{offer}" })).resolves.toMatchObject({
      status: "working",
      template: { version: 3 },
    });

    expect(mockReportError).not.toHaveBeenCalled();
    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: { missing: ["OPENROUTER_API_KEY"] },
    });
  });

  it("shows no preview of a lead contacted while its message was written", async () => {
    const product = await seedProduct();
    const lead = await seedReadyLead(product, 90);
    serveWriter(async () => {
      await repositories.lead.update(lead.id, { status: "contacted", sentText: "Old reply" });
      return writesReply(NEW_REPLY)();
    });

    await expect(updateTemplate(product)).resolves.toMatchObject({
      status: "working",
      preview: null,
    });
    await expect(storedLead(lead.id)).resolves.toMatchObject({
      status: "contacted",
      messages: OLD_MESSAGES,
      sentText: "Old reply",
    });
  });

  it("leaves a lead on the newest template when it changes during the preview", async () => {
    const product = await seedProduct();
    const lead = await seedReadyLead(product, 90);
    serveWriter(async () => {
      await changeReplyTemplate(product, 2);
      return writesReply(NEW_REPLY)();
    }, writesReply("The newest reply"));

    await expect(updateTemplate(product)).resolves.toMatchObject({
      template: { version: 2 },
      preview: { text: NEW_REPLY },
    });
    expect(sentJobs).toEqual(draftJobs(lead.id));
    await deliverDraft(lead.id);

    await expect(storedLead(lead.id)).resolves.toMatchObject({
      messages: { reply: written("The newest reply", null, 3) },
    });
  });

  it("queues what a failed first call missed, and costs nothing when repeated", async () => {
    const product = await seedProduct();
    const best = await seedReadyLead(product, 90);
    const second = await seedReadyLead(product, 80);
    const calls = serveWriter(writesReply(NEW_REPLY), writesReply(NEW_REPLY));
    failNextSend(new Error("queue unavailable"));

    await expect(updateTemplate(product)).rejects.toThrow("queue unavailable");
    expect(sentJobs).toEqual([]);

    await expect(updateTemplate(product)).resolves.toMatchObject({
      status: "updated",
      template: { version: 2 },
      rewriting: 1,
    });
    expect(sentJobs).toEqual(draftJobs(second.id, best.id));
    await deliverDraft(second.id);
    await deliverDraft(best.id);

    await expect(updateTemplate(product)).resolves.toMatchObject({
      status: "updated",
      template: { version: 2 },
      preview: { lead_id: best.id, text: NEW_REPLY },
    });
    await deliverDraft(second.id);
    expect(calls).toHaveLength(2);
  });

  it("keeps a change that lands at the same moment, and gives up when it never fits", async () => {
    const product = await seedProduct();
    const { messageTemplate } = repositories;
    const update = messageTemplate.updateIfVersion.bind(messageTemplate);
    const write = vi.spyOn(messageTemplate, "updateIfVersion");
    write.mockImplementationOnce(async (input) => {
      await update({ ...input, text: TEMPLATES.reply.text, instructions: "Changed meanwhile." });
      return update(input);
    });

    await expect(updateTemplate(product)).resolves.toMatchObject({
      template: { text: NEW_TEXT, instructions: "Changed meanwhile.", version: 3 },
    });
    await expect(replyTemplateOf(product)).resolves.toMatchObject({
      text: NEW_TEXT,
      instructions: "Changed meanwhile.",
      version: 3,
    });

    write.mockClear();
    write.mockResolvedValue(false);
    await expect(updateTemplate(product, { text: "{offer}" })).rejects.toThrow("kept changing");
    expect(write).toHaveBeenCalledTimes(3);
  });

  it("changes nothing when the input is unusable", async () => {
    const product = await seedProduct();
    await seedReadyLead(product, 90);
    const allowed = /\{first_name\}, \{signal\}, \{offer\}/;

    for (const [input, message] of [
      [{}, /text.*instructions/],
      [{ text: " \u200B " }, /1 to 1000/],
      [{ text: "x".repeat(1001) }, /1 to 1000/],
      [{ channel: "email", text: "x".repeat(2001) }, /1 to 2000/],
      [{ text: NEW_TEXT, instructions: "x".repeat(1001) }, /at most 1000/],
      [{ text: "Hi {last_name}" }, allowed],
      [{ text: "Hi {first_name}}" }, allowed],
      [{ text: "Hi {off{signal}er}" }, allowed],
    ] as const) {
      await expect(updateTemplate(product, input)).rejects.toMatchObject({
        code: "invalid_input",
        message: expect.stringMatching(message),
      });
    }

    const templates = await repositories.messageTemplate.listByProductId(product.id);
    expect(templates.map(({ version }) => version)).toEqual([1, 1, 1]);
    expect(sentJobs).toEqual([]);
  });

  it("takes text and instructions up to their limits, cleaned", async () => {
    const product = await seedProduct();
    const text = "x".repeat(2000);
    const instructions = "y".repeat(1000);

    await expect(
      updateTemplate(product, { channel: "email", text: `\u200B${text}\n`, instructions }),
    ).resolves.toMatchObject({ template: { text, instructions, version: 2 } });
  });

  it("sends the assistant to get_product when there is no template yet", async () => {
    const product = await seedSubscriber("acme");

    await expect(updateTemplate(product)).resolves.toEqual({
      status: "no_template",
      product_id: product.id,
      next_step: expect.stringContaining("get_product"),
    });
  });

  it("answers another organization's product like one that does not exist", async () => {
    const product = await seedProduct();
    const { organizationId } = await seedSubscriber("rival");

    await expect(updateTemplate({ id: product.id, organizationId })).rejects.toMatchObject(
      NOT_FOUND,
    );
    await expect(updateTemplate({ id: "unknown", organizationId })).rejects.toMatchObject(
      NOT_FOUND,
    );
    await expect(replyTemplateOf(product)).resolves.toMatchObject({ version: 1 });
  });
});

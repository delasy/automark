import { describe, expect, it } from "vitest";
import * as z from "zod";
import { getPlaybookTool } from "../../../../src/engine/tools/get-playbook.tool.js";
import { loadTools } from "../../../../src/engine/tools/registry.js";

const TextsSchema = z.array(z.string().min(1)).min(1);

const SendingSchema = z.strictObject({
  topic: z.string(),
  before_sending: TextsSchema,
  who_sends: TextsSchema,
  platforms: z.array(
    z.strictObject({ platform: z.string(), steps: TextsSchema, rule: z.string().min(1) }),
  ),
  pace: TextsSchema,
  report_back: z.string(),
  next_step: z.string().min(1),
});

const DailyRunSchema = z.strictObject({
  topic: z.literal("daily_run"),
  prompt: z.string(),
  assistants: z.array(
    z.strictObject({
      assistant: z.string(),
      steps: TextsSchema,
      good_to_know: TextsSchema,
      more: z.httpUrl(),
    }),
  ),
  next_step: z.string().min(1),
});

async function getPlaybook(input: object) {
  return getPlaybookTool.call(
    { organizationId: "organization-1", role: "owner", userId: "user-1" },
    input,
  );
}

async function getSending(topic: string) {
  return SendingSchema.parse(await getPlaybook({ topic }));
}

async function getDailyRun(input: object = {}) {
  return DailyRunSchema.parse(await getPlaybook({ topic: "daily_run", ...input }));
}

describe("get_playbook", () => {
  it.each(["reply", "direct"])(
    "says for %s that the founder presses send, or the assistant once they heard the platform's rule",
    async (topic) => {
      const { platforms, who_sends: whoSends, ...playbook } = await getSending(topic);

      expect(playbook.topic).toBe(topic);
      expect(whoSends[0]).toContain("By default the founder presses send");
      expect(whoSends[1]).toMatch(/when the founder asked.*Before the first time.*`rule`/);
      expect(new Map(platforms.map(({ platform, rule }) => [platform, rule]))).toEqual(
        new Map([
          ["reddit", expect.stringContaining("spam")],
          ["x", expect.stringContaining("permanent suspension")],
          ["linkedin", expect.stringContaining("may restrict the account")],
        ]),
      );
      expect(playbook.pace.join(" ")).toContain("at most about 10 a day per platform");
      expect(playbook.report_back).toMatch(/record_outcomes.*`contacted`.*`sent_text`/);
    },
  );

  it("sends an email from the founder's own mailbox, and only after a yes", async () => {
    const { platforms, report_back: reportBack } = await getSending("email");

    expect(platforms.map(({ platform }) => platform)).toEqual(["email"]);
    expect(platforms[0]?.steps[0]).toMatch(/mail connector.*draft.*only after a yes/);
    expect(reportBack).toContain("record_outcomes");
  });

  it("says what to do with a direct message that has no address", async () => {
    const { before_sending: beforeSending } = await getSending("direct");

    expect(beforeSending.at(-1)).toMatch(/`send_to` is null.*ask the founder/);
  });

  it.each(["reply", "direct", "email"])(
    "never asks for a post in the checks before %s, because a new follower has none",
    async (topic) => {
      const { before_sending: beforeSending } = await getSending(topic);

      expect(beforeSending.join(" ")).toMatch(/the page is still there.*the person still fits/);
      expect(beforeSending.join(" ")).not.toMatch(/\bpost\b/);
    },
  );

  it("falls back from a message on X to the reply only when there is a post", async () => {
    const { platforms } = await getSending("direct");

    expect(platforms.find(({ platform }) => platform === "x")?.steps.at(-1)).toMatch(
      /use the reply if there is a post/,
    );
  });

  it("gives the daily run for all five assistants, none of them tried yet", async () => {
    const { assistants } = await getDailyRun();

    expect(assistants.map(({ assistant }) => assistant)).toEqual([
      "claude",
      "chatgpt",
      "gemini",
      "antigravity",
      "grok",
    ]);

    for (const { good_to_know: goodToKnow } of assistants) {
      expect(goodToKnow.at(-1)).toContain("We have not tried this with Huglead yet");
    }
  });

  it("gives only the assistant asked for, with the same prompt", async () => {
    const [all, one] = await Promise.all([getDailyRun(), getDailyRun({ assistant: "gemini" })]);

    expect(one).toEqual({
      ...all,
      assistants: all.assistants.filter(({ assistant }) => assistant === "gemini"),
    });
  });

  it("names only reading tools in the daily prompt", async () => {
    const [{ prompt }, tools] = await Promise.all([getDailyRun(), loadTools()]);
    const named = tools.filter(({ name }) => prompt.includes(name));

    expect(named.map(({ hints, name }) => [name, hints.readOnly])).toEqual([["list_leads", true]]);
    expect(prompt).toContain("Do not send anything");
  });

  it.each([{}, { topic: "fax" }, { topic: "daily_run", assistant: "other" }])(
    "refuses %j",
    async (input) => {
      await expect(getPlaybook(input)).rejects.toMatchObject({ code: "invalid_input" });
    },
  );
});

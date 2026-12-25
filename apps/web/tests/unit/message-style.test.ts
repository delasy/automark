import type { MessageStyleDto } from "@huglead/shared/dtos";
import { describe, expect, it } from "vitest";
import {
  isStyleChanged,
  MessageStyleFormSchema,
  styleSaveHint,
  templateCoverage,
  templateTextProblem,
  toMessageStyleFormValues,
} from "../../src/lib/message-style";

const AI_STYLE: MessageStyleDto = {
  mode: "ai",
  text: null,
  senderName: "Ada Lovelace",
  checkedLeads: 40,
  knownFor: { first_name: 2, last_name: 2, company: 0, job_title: 1, sender_name: 40 },
  unsentLeads: 40,
  unwrittenLeads: 0,
};
const REACH = { checkedLeads: 40, missing: [], reachedLeads: 40, tooLongLeads: 0 };

describe("the message style form", () => {
  it("starts from what is saved", () => {
    expect(toMessageStyleFormValues(AI_STYLE)).toStrictEqual({ mode: "ai", text: "" });
    expect(
      toMessageStyleFormValues({ ...AI_STYLE, mode: "template", text: "Hi {first_name}" }),
    ).toStrictEqual({ mode: "template", text: "Hi {first_name}" });
  });

  it("sends the text only with the template, so an unfinished one never blocks the AI choice", () => {
    expect(MessageStyleFormSchema.parse({ mode: "ai", text: "Hi {oops" })).toStrictEqual({
      mode: "ai",
    });
    expect(MessageStyleFormSchema.parse({ mode: "template", text: " Hi " })).toStrictEqual({
      mode: "template",
      text: "Hi",
    });
  });

  it("puts a broken template's problem on the text field", () => {
    const { error } = MessageStyleFormSchema.safeParse({ mode: "template", text: "Hi {signal}" });

    expect(error?.issues.map(({ path }) => path)).toStrictEqual([["text"]]);
  });

  it.each([
    ["another choice", { mode: "template", text: "" }, true],
    ["text typed and left behind for the AI choice", { mode: "ai", text: "Hi" }, false],
  ] as const)("knows whether %s is a change", (_case, typed, isChanged) => {
    expect(isStyleChanged({ mode: "ai", text: "" }, typed)).toBe(isChanged);
  });

  it("counts other words as a change of the template, and spaces around them as none", () => {
    const saved = { mode: "template", text: "Hi" } as const;

    expect(isStyleChanged(saved, { mode: "template", text: "Hey" })).toBe(true);
    expect(isStyleChanged(saved, { mode: "template", text: " Hi " })).toBe(false);
  });
});

describe("templateTextProblem", () => {
  it("names an unknown variable and accepts a known one", () => {
    expect(templateTextProblem("Hi {signal}")).toContain("{signal}");
    expect(templateTextProblem("Hi {first_name}")).toBeNull();
  });
});

describe("templateCoverage", () => {
  it("says how many leads get the message and what the others miss", () => {
    expect(
      templateCoverage(
        {
          checkedLeads: 40,
          missing: [
            { leads: 36, variable: "first_name" },
            { leads: 38, variable: "company" },
          ],
          reachedLeads: 1,
          tooLongLeads: 1,
        },
        40,
      ),
    ).toStrictEqual({
      gaps: ["First name unknown for 36", "Company unknown for 38", "Too long for 1"],
      isReaching: true,
      summary: "1 of 40 unsent leads gets this message.",
    });
  });

  it("names no gap when every lead gets it", () => {
    expect(templateCoverage(REACH, 40)).toStrictEqual({
      gaps: [],
      isReaching: true,
      summary: "40 of 40 unsent leads get this message.",
    });
  });

  it("tells a template that nobody can get from one that works", () => {
    const missing = [{ leads: 40, variable: "company" as const }];

    expect(templateCoverage({ ...REACH, missing, reachedLeads: 0 }, 40)).toMatchObject({
      isReaching: false,
      summary: expect.stringMatching(/^0 of 40/u),
    });
  });

  it("says when only the best leads were checked", () => {
    expect(templateCoverage({ ...REACH, checkedLeads: 500 }, 900)?.summary).toContain(
      "your best 500 unsent leads",
    );
  });

  it("says nothing without leads", () => {
    expect(templateCoverage({ ...REACH, checkedLeads: 0, reachedLeads: 0 }, 0)).toBeNull();
  });
});

describe("styleSaveHint", () => {
  const hint = (mode: MessageStyleDto["mode"], unsentLeads: number, unwrittenLeads = 0) =>
    styleSaveHint({ unsentLeads, unwrittenLeads }, mode);

  it("says how many messages the template changes, and that sent ones stay", () => {
    expect(hint("template", 40)).toMatch(/40 unsent leads.*marked as sent stay/u);
    expect(hint("template", 1)).toContain("1 unsent lead right away");
  });

  it("says how many messages Huglead writes and how many come back", () => {
    const mixed = hint("ai", 40, 6);

    expect(mixed).toMatch(/writes a message for 6 unsent leads, about 10 a minute/u);
    expect(mixed).toMatch(/34 unsent leads go back/u);
    expect(mixed).toMatch(/marked as sent stay/u);
  });

  it("promises no new writing when every message exists, and no return when none does", () => {
    expect(hint("ai", 1)).toMatch(/^1 unsent lead goes back/u);
    expect(hint("ai", 3, 3)).not.toContain("back");
  });

  it("speaks of new leads while there are none to change", () => {
    expect(hint("template", 0)).toMatch(/every new lead/iu);
    expect(hint("ai", 0)).toMatch(/every new lead/iu);
  });
});

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { templateVariables } from "../../src/constants/index.js";
import {
  fillTemplate,
  templateProblem,
  templateToken,
  templateVariablesIn,
} from "../../src/utils/index.js";
import { SaveMessageStyleBodySchema } from "../../src/validators/index.js";

const variable = fc.constantFrom(...templateVariables);
const words = fc.string().filter((text) => !/[{}[\]]/.test(text));
const fallback = words
  .filter((text) => !text.includes("|"))
  .map((text) => text.trim())
  .filter((text) => text !== "");
const template = fc.array(fc.oneof(words, variable.map(templateToken)), { minLength: 1 });

describe("message templates", () => {
  it("put a value in as it is, even when it looks like another variable", () => {
    fc.assert(
      fc.property(template, fc.string(), (parts, value) => {
        const filled = fillTemplate(parts.join(""), () => value);
        const tokens = new Set(templateVariables.map(templateToken));

        expect(filled).toBe(parts.map((part) => (tokens.has(part) ? value : part)).join(""));
      }),
    );
  });

  it("give the words after | to whoever fills them in, and accept them", () => {
    fc.assert(
      fc.property(variable, fallback, words, (name, instead, before) => {
        const text = `${before}{${name}|${instead}}`;

        expect(fillTemplate(text, (_, given) => given ?? "")).toBe(`${before}${instead}`);
        expect(fillTemplate(text, (filled) => filled)).toBe(`${before}${name}`);
        expect(templateVariablesIn(text)).toStrictEqual([name]);
        expect(templateProblem(text)).toBeNull();
      }),
    );
  });

  it("keep a name in braces that is no variable", () => {
    expect(fillTemplate("Hi {first_name}, {signal}", () => "Robin")).toBe("Hi Robin, {signal}");
  });

  it("name each variable once, and only whole known ones", () => {
    expect(
      templateVariablesIn("{company}, {first_name} {company} {signal} {last_name"),
    ).toStrictEqual(["first_name", "company"]);
  });

  it("have no problem when they hold only words and known variables", () => {
    fc.assert(
      fc.property(template, (parts) => {
        expect(templateProblem(parts.join(""))).toBeNull();
      }),
    );
  });

  it.each([
    ["Hi {firstname}", "{firstname}"],
    ["Hi {First_Name}", "{First_Name}"],
    ["Hi {}", "{}"],
    ["Hi [First Name]", "[First Name]"],
    ["Hi {{first_name}}", "{{first_name}}"],
    ["Hi {first_name", "{ }"],
    ["Hi there :]", "[ ]"],
    ["Hi {first_name|}", "{first_name|}"],
    ["Hi {first_name| }", "{first_name| }"],
    ["Hi {first_name|there|you}", "{first_name|there|you}"],
    ["Hi {firstname|there}", "{firstname|there}"],
    ["Hi [first_name|there]", "[first_name|there]"],
  ])("refuse %s, and show what is wrong", (text, shown) => {
    const parsed = SaveMessageStyleBodySchema.safeParse({ mode: "template", text });

    expect(templateProblem(text)).toContain(shown);
    expect(parsed.error?.issues[0]?.message).toBe(templateProblem(text));
  });

  it("refuse a fallback that is empty once invisible characters are gone", () => {
    const text = "Hi {first_name|\u200B}";

    expect(SaveMessageStyleBodySchema.safeParse({ mode: "template", text }).success).toBe(false);
  });

  it("keep line breaks and drop invisible characters when they are saved", () => {
    const text = " Hi {first_name},\n\nworth a\u200B look? ";

    expect(SaveMessageStyleBodySchema.parse({ mode: "template", text })).toStrictEqual({
      mode: "template",
      subject: null,
      text: "Hi {first_name},\n\nworth a look?",
    });
  });

  it.each(["", " \u200B ", "Two\nlines", "Hi {signal}", "a".repeat(101)])(
    "refuse the email subject %j",
    (subject) => {
      const parsed = SaveMessageStyleBodySchema.safeParse({
        mode: "template",
        subject,
        text: "Hi",
      });

      expect(parsed.error?.issues.map(({ path }) => path)).toStrictEqual([["subject"]]);
    },
  );

  it.each(["", " \u200B ", "a".repeat(1001)])("are 1 to 1000 visible characters long", (text) => {
    expect(SaveMessageStyleBodySchema.safeParse({ mode: "template", text }).success).toBe(false);
  });
});

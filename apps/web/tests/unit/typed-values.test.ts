import { productLimits } from "@huglead/shared/constants";
import { UpdateProductBodySchema } from "@huglead/shared/validators";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  addTypedValues,
  splitTypedText,
  typedTextNotice,
  withTypedValues,
} from "../../src/lib/typed-values";

const LIMITS = { ITEM_MAX_LENGTH: 12, MAX_ITEMS: 4 };
const COMPANIES = { ITEM_MAX_LENGTH: 30, MAX_ITEMS: 50, hasCompanyNames: true };

function typedKeyByKey(text: string): string[] {
  let field = "";
  let values: string[] = [];

  for (const key of text) {
    const { finished, rest } = splitTypedText(field + key, COMPANIES);
    values = withTypedValues(values, finished, COMPANIES);
    field = rest;
  }

  return withTypedValues(values, field, COMPANIES);
}

describe("splitTypedText", () => {
  it.each<[string, string, string]>([
    ["", "", ""],
    ["Own", "", "Own"],
    ["Owner,", "Owner", ""],
    ["Owner, Chef", "Owner", "Chef"],
    ["Owner, Chef, Ba", "Owner, Chef", "Ba"],
    ["A title that is far too long", "", "A title that"],
  ])("keeps what follows the last comma of %j in the field", (text, finished, rest) => {
    expect(splitTypedText(text, LIMITS)).toEqual({ finished, rest });
  });

  it.each<[string, string, string]>([
    [",", "", ""],
    ["Acme,", "", "Acme,"],
    ["Acme, I", "", "Acme, I"],
    ["Acme, In", "", "Acme, In"],
    ["Acme, Ini", "Acme", "Ini"],
    ["Acme, Inc.,", "", "Acme, Inc.,"],
    ["Acme, In,", "Acme", "In,"],
    ["Globex, Acme Co., Ltd", "Globex", "Acme Co., Ltd"],
    ["Acme, Globex", "Acme", "Globex"],
    ["A company of thirty characters, In", "", "A company of thirty characters, In"],
  ])(
    "waits with a company name in %j until its legal form is ruled out",
    (text, finished, rest) => {
      expect(splitTypedText(text, COMPANIES)).toEqual({ finished, rest });
    },
  );
});

describe("withTypedValues", () => {
  it.each<[string, string, string[]]>([
    ["nothing", "", ["Owner"]],
    ["only commas and spaces", " , ,", ["Owner"]],
    ["one value", "  Chef ", ["Owner", "Chef"]],
    ["several values", "Chef, Baker", ["Owner", "Chef", "Baker"]],
    ["lines and wide gaps", "Head\n  chef", ["Owner", "Head chef"]],
    ["a repeat in other letters", "OWNER, Chef, chef", ["Owner", "Chef"]],
    ["a value that is too long", "Head of everything", ["Owner", "Head of ever"]],
    ["more than fits", "A, B, C, D, E", ["Owner", "A", "B", "C"]],
  ])("adds %s", (_case, text, expected) => {
    expect(withTypedValues(["Owner"], text, LIMITS)).toEqual(expected);
  });

  it.each<[string, string[]]>([
    ["Acme, Inc.", ["Acme, Inc."]],
    ["Acme, Globex", ["Acme", "Globex"]],
    ["Acme, INC, Globex, llc", ["Acme, INC", "Globex, llc"]],
    ["Acme Co., Ltd., Globex", ["Acme Co., Ltd.", "Globex"]],
    ["Acme, S.A., Globex, S. A. S.", ["Acme, S.A.", "Globex, S. A. S."]],
    ["Acme, GmbH & Co. KG", ["Acme, GmbH & Co. KG"]],
    ["Acme, , Ltd", ["Acme, Ltd"]],
    ["Acme, Incubators, Costa", ["Acme", "Incubators", "Costa"]],
    ["Inc.", ["Inc."]],
    ["A company of thirty characters, Inc.", ["A company of thirty characters"]],
  ])("keeps a company and its legal form together: %j", (text, expected) => {
    expect(withTypedValues([], text, COMPANIES)).toEqual(expected);
    expect(typedKeyByKey(text)).toEqual(expected);
  });

  it("answers the same however company names are typed or pasted", () => {
    const part = fc.constantFrom("Acme", "Globex", "In", "Inc.", "LLC", "S.A.", "Co", "Coast", "");

    fc.assert(
      fc.property(fc.array(part, { maxLength: 6 }), (parts) => {
        const text = ["Initech", ...parts].join(", ");
        const pasted = withTypedValues([], text, COMPANIES);

        expect(typedKeyByKey(text)).toEqual(pasted);
        expect(pasted.filter((value) => /^(?:Inc\.|LLC|S\.A\.|Co)$/u.test(value))).toEqual([]);
      }),
    );
  });

  it("splits every comma where no company names are asked for", () => {
    expect(withTypedValues([], "Owner, CO", LIMITS)).toEqual(["Owner", "CO"]);
  });

  it("only ever answers values that can be saved, and keeps the ones already there", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.constantFrom("Owner", "Chef", "Baker"), { maxLength: 3 }),
        fc.oneof(
          fc.string({ unit: "binary" }),
          fc.array(fc.string()).map((all) => all.join(",")),
        ),
        (values, text) => {
          const added = withTypedValues(values, text, LIMITS);
          const keys = added.map((value) => value.toLowerCase());

          expect(added.slice(0, values.length)).toEqual(values);
          expect(added.length).toBeLessThanOrEqual(LIMITS.MAX_ITEMS);
          expect(new Set(keys).size).toBe(keys.length);
          expect(withTypedValues(added, text, LIMITS).slice(0, added.length)).toEqual(added);

          for (const value of added) {
            expect(value).toBe(value.trim());
            expect(value).not.toBe("");
            expect(value).not.toContain(",");
            expect(value.length).toBeLessThanOrEqual(LIMITS.ITEM_MAX_LENGTH);
          }
        },
      ),
    );
  });
});

describe("what is not added", () => {
  const FULL = ["Owner", "Chef", "Baker"];
  const THREE = { ITEM_MAX_LENGTH: 12, MAX_ITEMS: 3 };
  const TEXTS = fc.array(fc.constantFrom("Owner", "owner", "Chef", "Baker", "Lawyer", "?!", " "));

  it("stays in the field when it is over the limit, and the limit is named", () => {
    expect(addTypedValues(["Owner"], "Chef, Baker, Lawyer, Judge", THREE)).toEqual({
      added: ["Chef", "Baker"],
      notice: "3 is the most you can add. Remove one to add another.",
      rest: "Lawyer, Judge",
      values: FULL,
    });
  });

  it("names the limit before a repeat, and a repeat only when nothing was added", () => {
    expect(addTypedValues(FULL, "chef, Lawyer", THREE)).toMatchObject({
      notice: "3 is the most you can add. Remove one to add another.",
      rest: "Lawyer",
    });
    expect(addTypedValues(FULL, " chef ", THREE)).toMatchObject({
      notice: 'You already have "chef".',
      rest: "",
    });
    expect(addTypedValues(["Owner"], "owner, Chef", THREE)).toMatchObject({
      added: ["Chef"],
      notice: null,
      rest: "",
    });
  });

  it("is always kept with a reason, unless it is already in the list", () => {
    fc.assert(
      fc.property(fc.subarray(FULL), TEXTS, fc.constantFrom(1, 8), (start, typed, MAX_WORDS) => {
        const limits = { ...THREE, MAX_WORDS };
        const { notice, rest, values } = addTypedValues(start, typed.join(","), limits);
        const known = new Set(values.map((value) => value.toLowerCase()));
        const left = rest === "" ? [] : rest.split(", ");

        for (const text of typed.filter((value) => value !== " ")) {
          expect(known.has(text.toLowerCase()) || left.includes(text)).toBe(true);
        }

        expect(left.length > 0 && notice === null).toBe(false);
        expect(addTypedValues(values, rest, limits)).toMatchObject({ added: [], rest });
      }),
    );
  });
});

describe("values with a limit on their words", () => {
  const KEYWORDS = productLimits.keywords;
  const NINE_WORDS = "one two three four five six seven eight nine";
  const EIGHT_WORDS = "one two three four five six seven eight";

  it("cuts a value at its last allowed word, while typing and when pasted", () => {
    expect(splitTypedText(NINE_WORDS, KEYWORDS).rest.trimEnd()).toBe(EIGHT_WORDS);
    expect(withTypedValues([], NINE_WORDS, KEYWORDS)).toEqual([EIGHT_WORDS]);
  });

  it("keeps a value without a letter or digit in the field, with the reason", () => {
    expect(addTypedValues([], "?!, logo, \u{1F600}", KEYWORDS)).toEqual({
      added: ["logo"],
      notice: "Use letters or numbers.",
      rest: "?!, \u{1F600}",
      values: ["logo"],
    });
  });

  it("explains what is cut while typing", () => {
    expect(typedTextNotice(EIGHT_WORDS, KEYWORDS)).toBeNull();
    expect(typedTextNotice(NINE_WORDS, KEYWORDS)).toBe("Use up to 8 words.");
    expect(typedTextNotice(NINE_WORDS, LIMITS)).toBeNull();
  });

  it("only ever answers keywords that can be saved", () => {
    const typed = fc.oneof(
      fc.string({ unit: "binary" }),
      fc.array(
        fc.constantFrom("logo", "a", "?", "\u0301", ",", "l'\u00e9t\u00e9", "\u{1F600}", "c++"),
      ),
    );

    fc.assert(
      fc.property(typed, (parts) => {
        const text = typeof parts === "string" ? parts : parts.join(" ");
        const keywords = withTypedValues([], text, KEYWORDS);

        expect(UpdateProductBodySchema.safeParse({ keywords }).data).toEqual({ keywords });
      }),
    );
  });
});

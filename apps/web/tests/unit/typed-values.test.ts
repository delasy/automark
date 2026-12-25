import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { splitTypedText, withTypedValues } from "../../src/lib/typed-values";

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

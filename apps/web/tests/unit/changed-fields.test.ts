import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { changedFields, refreshedFields } from "../../src/lib/changed-fields";

const SAVED = { features: ["Reminders", "Reports"], name: "Acme" };

const word = fc.stringMatching(/^[a-z]{1,4}$/u);
const padding = fc.constantFrom("", " ", "  ");
const values = fc.record({ features: fc.array(word, { maxLength: 3 }), name: word });

describe("changedFields", () => {
  it("keeps the fields that say something else than what is saved, as they were typed", () => {
    expect(changedFields(SAVED, { ...SAVED, name: "Acme Next " })).toEqual({ name: "Acme Next " });
    expect(changedFields(SAVED, { ...SAVED, features: ["Reports", "Reminders"] })).toEqual({
      features: ["Reports", "Reminders"],
    });
    expect(changedFields(SAVED, { ...SAVED, features: [] })).toEqual({ features: [] });
  });

  it("calls spaces around a text and blank rows no change", () => {
    fc.assert(
      fc.property(values, padding, padding, (saved, before, after) => {
        const typed = {
          features: [before, ...saved.features.map((item) => `${before}${item}${after}`), after],
          name: `${before}${saved.name}${after}`,
        };

        expect(changedFields(saved, typed)).toEqual({});
      }),
    );
  });
});

describe("refreshedFields", () => {
  it("takes over what was saved elsewhere, but never in a field that is being typed in", () => {
    const saved = { features: ["Exports"], name: "Acme Ltd" };

    expect(refreshedFields(SAVED, { ...SAVED, name: "Acme Next" }, saved)).toEqual({
      features: ["Exports"],
    });
  });

  it("leaves every field alone while nothing new is saved", () => {
    fc.assert(
      fc.property(values, values, (shown, typed) => {
        expect(refreshedFields(shown, typed, shown)).toEqual({});
      }),
    );
  });
});

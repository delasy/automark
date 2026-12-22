import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { countLabel } from "../../src/utils/copy.util.js";

const word = fc.string({ minLength: 1 });
const anyCount = fc.oneof(fc.integer(), fc.double());
const notOne = anyCount.filter((count) => count !== 1);

describe("countLabel", () => {
  it("names a count of one in the singular", () => {
    fc.assert(
      fc.property(word, fc.option(word, { nil: undefined }), (singular, plural) => {
        expect(countLabel(1, singular, { plural })).toBe(`1 ${singular}`);
      }),
    );
  });

  it("names any other count in the given plural", () => {
    fc.assert(
      fc.property(notOne, word, word, (count, singular, plural) => {
        expect(countLabel(count, singular, { plural })).toBe(`${count} ${plural}`);
      }),
    );
  });

  it("adds an s to the singular for any other count when no plural is given", () => {
    fc.assert(
      fc.property(notOne, word, (count, singular) => {
        expect(countLabel(count, singular)).toBe(`${count} ${singular}s`);
      }),
    );
  });

  it("writes a given preformatted count in place of the count, keeping the count's number", () => {
    fc.assert(
      fc.property(anyCount, word, word, word, (count, singular, plural, shown) => {
        expect(countLabel(count, singular, { plural, shown })).toBe(
          `${shown} ${count === 1 ? singular : plural}`,
        );
      }),
    );
  });
});

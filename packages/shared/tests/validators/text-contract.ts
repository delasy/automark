import fc from "fast-check";

interface TextLengthBounds {
  minLength: number;
  maxLength: number;
}

const padding = fc.constantFrom("", " ", "  ", "\t", "\n", " \n ");

const textUnit = fc.oneof(
  { weight: 1, arbitrary: fc.constantFrom("—", "–", "-", " ", "\n", "\t") },
  { weight: 6, arbitrary: fc.string({ unit: "grapheme-ascii", minLength: 1, maxLength: 1 }) },
);

function nearLength(boundary: number): fc.Arbitrary<string> {
  return fc
    .integer({ min: Math.max(0, boundary - 2), max: boundary + 2 })
    .chain((length) => fc.string({ unit: "grapheme-ascii", minLength: length, maxLength: length }))
    .filter((text) => text.trim() === text);
}

export function paddedText({ minLength, maxLength }: TextLengthBounds): fc.Arbitrary<string> {
  return fc
    .tuple(
      padding,
      fc.oneof(
        fc.string({ unit: textUnit, maxLength: maxLength + 10 }),
        nearLength(minLength),
        nearLength(maxLength),
      ),
      padding,
    )
    .map(([before, text, after]) => `${before}${text}${after}`);
}

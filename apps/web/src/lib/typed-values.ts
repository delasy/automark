import { cleanUntrustedText } from "@huglead/shared/utils";

export interface ValueLimits {
  ITEM_MAX_LENGTH: number;
  MAX_ITEMS: number;
  hasCompanyNames?: boolean;
}

interface TypedText {
  finished: string;
  rest: string;
}

const LEGAL_FORMS: readonly string[] = [
  "a/s",
  "ab",
  "ag",
  "bv",
  "co",
  "coltd",
  "corp",
  "corporation",
  "gmbh",
  "gmbh&cokg",
  "inc",
  "incorporated",
  "limited",
  "llc",
  "llp",
  "ltd",
  "nv",
  "oy",
  "oyj",
  "plc",
  "pteltd",
  "ptyltd",
  "sa",
  "sarl",
  "sas",
  "srl",
];

function withoutDots(part: string): string {
  return part.replace(/[\s.]/g, "").toLowerCase();
}

function isLegalForm(part: string): boolean {
  return LEGAL_FORMS.includes(withoutDots(part));
}

function mayBecomeLegalForm(part: string): boolean {
  const typed = withoutDots(part);
  return LEGAL_FORMS.some((form) => form.startsWith(typed));
}

function startOfCompanyName(parts: readonly string[]): number {
  const last = parts.length - 1;
  const start = parts.findLastIndex(
    (part, index) =>
      part.trim() !== "" && !(index === last ? mayBecomeLegalForm(part) : isLegalForm(part)),
  );

  return start === -1 ? last : start;
}

export function splitTypedText(
  text: string,
  { ITEM_MAX_LENGTH, hasCompanyNames = false }: Readonly<ValueLimits>,
): TypedText {
  const parts = text.split(",");
  const last = parts.length - 1;
  const start = hasCompanyNames ? startOfCompanyName(parts) : last;
  const rest = parts.slice(start).join(",").trimStart();

  return {
    finished: parts.slice(0, start).join(","),
    rest: start === last ? rest.slice(0, ITEM_MAX_LENGTH) : rest,
  };
}

function typedParts(
  text: string,
  { ITEM_MAX_LENGTH, hasCompanyNames = false }: Readonly<ValueLimits>,
): string[] {
  const parts: string[] = [];

  for (const typed of text.split(",")) {
    const part = cleanUntrustedText(typed.replace(/\s+/g, " "), ITEM_MAX_LENGTH).trimEnd();
    const name = parts.at(-1);

    if (hasCompanyNames && name !== undefined && isLegalForm(part)) {
      const fullName = `${name}, ${part}`;
      parts[parts.length - 1] = fullName.length > ITEM_MAX_LENGTH ? name : fullName;
    } else if (part !== "") {
      parts.push(part);
    }
  }

  return parts;
}

export function withTypedValues(
  values: readonly string[],
  text: string,
  limits: Readonly<ValueLimits>,
): string[] {
  const known = new Set(values.map((value) => value.toLowerCase()));
  const added = [...values];

  for (const value of typedParts(text, limits)) {
    const key = value.toLowerCase();

    if (!known.has(key) && added.length < limits.MAX_ITEMS) {
      known.add(key);
      added.push(value);
    }
  }

  return added;
}

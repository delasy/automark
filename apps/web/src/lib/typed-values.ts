import { cleanUntrustedText, searchWordStarts } from "@huglead/shared/utils";
import { isLegalForm, mayBecomeLegalForm } from "./legal-forms";

export interface ValueLimits {
  ITEM_MAX_LENGTH: number;
  MAX_ITEMS: number;
  MAX_WORDS?: number;
  hasCompanyNames?: boolean;
}

export interface TypedAddition {
  added: string[];
  notice: string | null;
  rest: string;
  values: string[];
}

interface TypedText {
  finished: string;
  rest: string;
}

function withinWords(text: string, { MAX_WORDS }: Readonly<ValueLimits>): string {
  return MAX_WORDS === undefined ? text : text.slice(0, searchWordStarts(text)[MAX_WORDS]);
}

function isUsable(part: string, { MAX_WORDS }: Readonly<ValueLimits>): boolean {
  return part !== "" && (MAX_WORDS === undefined || searchWordStarts(part).length > 0);
}

function startOfCompanyName(parts: readonly string[]): number {
  const last = parts.length - 1;
  const start = parts.findLastIndex(
    (part, index) =>
      part.trim() !== "" && !(index === last ? mayBecomeLegalForm(part) : isLegalForm(part)),
  );

  return start === -1 ? last : start;
}

export function splitTypedText(text: string, limits: Readonly<ValueLimits>): TypedText {
  const { ITEM_MAX_LENGTH, hasCompanyNames = false } = limits;
  const parts = text.split(",");
  const last = parts.length - 1;
  const start = hasCompanyNames ? startOfCompanyName(parts) : last;
  const rest = parts.slice(start).join(",").trimStart();

  return {
    finished: parts.slice(0, start).join(","),
    rest: start === last ? withinWords(rest.slice(0, ITEM_MAX_LENGTH), limits) : rest,
  };
}

function typedParts(text: string, limits: Readonly<ValueLimits>): string[] {
  const { ITEM_MAX_LENGTH, hasCompanyNames = false } = limits;
  const parts: string[] = [];

  for (const typed of text.split(",")) {
    const cleaned = cleanUntrustedText(typed.replace(/\s+/g, " "), ITEM_MAX_LENGTH);
    const part = withinWords(cleaned, limits).trimEnd();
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

export function limitNotice(maxItems: number): string {
  return `${String(maxItems)} is the most you can add. Remove one to add another.`;
}

export function addTypedValues(
  values: readonly string[],
  text: string,
  limits: Readonly<ValueLimits>,
): TypedAddition {
  const known = new Set(values.map((value) => value.toLowerCase()));
  const added: string[] = [];
  const left: string[] = [];
  let notice: string | null = null;
  let repeat: string | null = null;

  for (const part of typedParts(text, limits)) {
    const key = part.toLowerCase();

    if (!isUsable(part, limits)) {
      left.push(part);
      notice ??= "Use letters or numbers.";
    } else if (known.has(key)) {
      repeat ??= `You already have "${part}".`;
    } else if (values.length + added.length >= limits.MAX_ITEMS) {
      left.push(part);
      notice = limitNotice(limits.MAX_ITEMS);
    } else {
      known.add(key);
      added.push(part);
    }
  }

  return {
    added,
    notice: notice ?? (added.length === 0 ? repeat : null),
    rest: left.join(", "),
    values: [...values, ...added],
  };
}

export function withTypedValues(
  values: readonly string[],
  text: string,
  limits: Readonly<ValueLimits>,
): string[] {
  return addTypedValues(values, text, limits).values;
}

export function typedTextNotice(text: string, { MAX_WORDS }: Readonly<ValueLimits>): string | null {
  return MAX_WORDS !== undefined && searchWordStarts(text).length > MAX_WORDS
    ? `Use up to ${String(MAX_WORDS)} words.`
    : null;
}

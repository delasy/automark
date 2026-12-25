const WHITESPACE_REGEX = /\s+/;
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
const NO_LETTER = "?";

export function initialsOf(name: string): string {
  const words = name
    .trim()
    .split(WHITESPACE_REGEX)
    .filter((word) => word.length > 0);
  const [first, second] = words;

  if (first === undefined) {
    return NO_LETTER;
  }

  return second === undefined
    ? first.slice(0, 2).toUpperCase()
    : (first.charAt(0) + second.charAt(0)).toUpperCase();
}

export function firstLetterOf(name: string): string {
  return LETTER_OR_DIGIT.exec(name)?.[0].toUpperCase() ?? NO_LETTER;
}

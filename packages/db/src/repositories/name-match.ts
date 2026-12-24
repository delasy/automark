const D1_MAX_LIKE_PATTERN_LENGTH = 50;
const NOT_LITERAL = /[^ -$&-~]/gu;

export function sameNamePattern(name: string): string {
  const pattern = name.normalize("NFC").replace(NOT_LITERAL, "_");

  return pattern.length > D1_MAX_LIKE_PATTERN_LENGTH
    ? `${pattern.slice(0, D1_MAX_LIKE_PATTERN_LENGTH - 1)}%`
    : pattern;
}

function foldedName(name: string): string {
  return name.normalize("NFC").toLowerCase();
}

export function isSameName(left: string, right: string): boolean {
  return foldedName(left) === foldedName(right);
}

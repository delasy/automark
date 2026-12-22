const WHITESPACE_REGEX = /\s+/;

export function initialsOf(name: string): string {
  const words = name
    .trim()
    .split(WHITESPACE_REGEX)
    .filter((word) => word.length > 0);
  const [first, second] = words;

  if (first === undefined) {
    return "?";
  }

  return second === undefined
    ? first.slice(0, 2).toUpperCase()
    : (first.charAt(0) + second.charAt(0)).toUpperCase();
}

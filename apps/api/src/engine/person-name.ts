export interface PersonName {
  first: string | null;
  last: string | null;
}

const NOTES = /\([^)]*\)|"[^"]*"|“[^”]*”|\p{Extended_Pictographic}/gu;
const AFTER_NAME = /\s*(?:[,|/•·]|\s[-–—]\s).*$/su;
const NAME_WORD = /^\p{L}[\p{L}\p{M}'’.-]*$/u;
const NOT_A_NAME: PersonName = { first: null, last: null };
const WITHOUT_SPACES = /[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const WORD_START = /(?<![\p{L}\p{M}'’])\p{L}|(?<=^\p{L}['’])\p{L}/gu;
const HIDDEN_NAMES = new Set(["linkedin member", "linkedin user"]);
const TITLES = new Set([
  "dr",
  "madam",
  "miss",
  "mr",
  "mrs",
  "ms",
  "mx",
  "prof",
  "professor",
  "sir",
]);
const SUFFIXES = new Set([
  "cfa",
  "cpa",
  "csm",
  "esq",
  "ii",
  "iii",
  "iv",
  "jr",
  "mba",
  "md",
  "msc",
  "phd",
  "pmp",
  "sr",
]);
const LAST_NAME_PARTICLES = new Set([
  "al",
  "bin",
  "da",
  "de",
  "del",
  "della",
  "den",
  "der",
  "di",
  "dos",
  "du",
  "el",
  "ibn",
  "la",
  "le",
  "ten",
  "ter",
  "van",
  "von",
]);

function plain(word: string): string {
  return word.replaceAll(".", "").toLowerCase();
}

function isShortened(word: string): boolean {
  return word.length < 2 || word.includes(".");
}

function withUsualCase(name: string): string {
  const isShouted = name.length > 3 && name === name.toUpperCase();

  return isShouted || name === name.toLowerCase()
    ? name.toLowerCase().replace(WORD_START, (letter) => letter.toUpperCase())
    : name;
}

function lastNameIn(words: readonly string[]): string | null {
  const last = words.at(-1) ?? "";
  const isWhole = words.slice(0, -1).every((word) => LAST_NAME_PARTICLES.has(plain(word)));

  return isShortened(last) || !isWhole ? null : words.join(" ");
}

export function personNameOf(text: string | null | undefined): PersonName {
  const stated = (text ?? "").normalize("NFC").replace(NOTES, " ").trim();
  const name = stated.replace(AFTER_NAME, "");
  const words = name.split(/\s+/).filter((word) => word !== "");

  if (words.length === 1 && name !== stated) {
    return NOT_A_NAME;
  }

  while (TITLES.has(plain(words[0] ?? ""))) {
    words.shift();
  }

  while (words.length > 1 && SUFFIXES.has(plain(words.at(-1) ?? ""))) {
    words.pop();
  }

  const isName =
    words.length > 0 &&
    words.every((word) => NAME_WORD.test(word)) &&
    !WITHOUT_SPACES.test(name) &&
    !HIDDEN_NAMES.has(words.join(" ").toLowerCase());

  if (!isName) {
    return NOT_A_NAME;
  }

  const [first = "", ...rest] = words;
  const last = lastNameIn(rest);

  return {
    first: isShortened(first) ? null : withUsualCase(first),
    last: last === null ? null : withUsualCase(last),
  };
}

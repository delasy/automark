import { textTerms } from "../fingerprint.js";

const ACCENTS = /\p{M}/gu;

export function plainKey(text: string): string {
  const plain = text.normalize("NFKD").replace(ACCENTS, "");

  return textTerms(plain)
    .filter((term) => term !== "and")
    .join(" ");
}

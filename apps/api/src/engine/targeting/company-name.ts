import { companyLegalForms } from "@huglead/shared/constants";
import { textTerms } from "../fingerprint.js";

const LONGEST_LEGAL_FORM = ["GmbH", "&", "Co.", "KG"].length;
const FORMS_THAT_ARE_WORDS: ReadonlySet<string> = new Set(["corporation", "limited"]);

function isLegalForm(words: readonly string[]): boolean {
  return companyLegalForms.includes(words.join("").replaceAll(".", "").toLowerCase());
}

function withoutLegalForms(words: readonly string[]): readonly string[] {
  const tail = words.slice(-LONGEST_LEGAL_FORM);
  const start = tail.findIndex((_, index) => isLegalForm(tail.slice(index)));

  return start === -1 ? words : withoutLegalForms(words.slice(0, start - tail.length));
}

export function companyTerms(name: string): string[] {
  const words = name
    .normalize("NFKC")
    .split(/[\s,]+/)
    .filter((word) => word !== "");
  const endsInWord = FORMS_THAT_ARE_WORDS.has(words.at(-1) ?? "");
  const terms = endsInWord ? [] : textTerms(withoutLegalForms(words).join(" "));

  return terms.length === 0 || isLegalForm(terms) ? textTerms(name) : terms;
}

export function isSameCompanyName(left: string, right: string): boolean {
  const name = companyTerms(left).join(" ");
  return name !== "" && name === companyTerms(right).join(" ");
}

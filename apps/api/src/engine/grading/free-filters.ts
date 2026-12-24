import { type Product, type Signal, SignalKind } from "@huglead/db";
import { competitorDomain, textTerms } from "../fingerprint.js";
import { canonicalProfileUrl } from "../person.js";

export type FilterReason =
  "too_old" | "own_company" | "competitor_employee" | "excluded_word" | "vendor_promotion";

export type FilterableSignal = Pick<
  Signal,
  | "authorHeadline"
  | "authorProfileUrl"
  | "companyDomain"
  | "companyName"
  | "kind"
  | "postedAt"
  | "text"
>;

export type FilterProfile = Pick<Product, "competitors" | "exclusions" | "name" | "url">;

interface Company {
  domain: string | null;
  name: string;
}

const HEADLINE_SEPARATORS = /[|,·•\r\n]/;
const NOT_STAFF_TERMS: ReadonlySet<string> = new Set(
  "ex former formerly previously prev looking trying using".split(" "),
);
const WORK_TERMS: ReadonlySet<string> = new Set(
  (
    "founder cofounder owner partner president vp svp evp chief ceo cto coo cfo cmo cpo cro ciso " +
    "head director manager lead engineer developer designer architect analyst scientist " +
    "researcher specialist associate representative rep executive recruiter marketer writer " +
    "advocate intern ae sdr bdr csm pm sales marketing product growth engineering design support " +
    "success operations ops finance work works working now currently"
  ).split(" "),
);

const LINK = /:\/\/|www\./i;
const PROMOTABLE_KINDS: ReadonlySet<SignalKind> = new Set([
  SignalKind.asking,
  SignalKind.complaining,
  SignalKind.describing,
  SignalKind.engaging,
]);
const PROMOTION_PHRASES = [
  "check out our",
  "try our",
  "sign up for our",
  "join our waitlist",
  "start your free trial",
  "get your free",
  "book a demo with",
  "use code",
  "use my code",
  "discount code",
  "dm me for",
  "dm us",
  "link in bio",
  "link in the comments",
].map(textTerms);

export function containsPhrase(terms: readonly string[], phrase: readonly string[]): boolean {
  return (
    phrase.length > 0 &&
    terms.some((_, start) => phrase.every((term, offset) => terms[start + offset] === term))
  );
}

function isWithinDomain(value: string | null, domain: string | null): boolean {
  const host = value === null ? null : competitorDomain(value);
  return host !== null && domain !== null && `.${host}`.endsWith(`.${domain}`);
}

function isNamed(companyName: string | null, name: readonly string[]): boolean {
  const terms = textTerms(companyName ?? "");
  return terms.length === name.length && containsPhrase(terms, name);
}

function worksAt(headline: string | null, name: readonly string[]): boolean {
  return (headline ?? "")
    .split(HEADLINE_SEPARATORS)
    .map((piece) => textTerms(piece.replaceAll("@", " at ")))
    .some(
      (terms) =>
        !terms.some((term) => NOT_STAFF_TERMS.has(term)) &&
        terms.some(
          (term, index) =>
            WORK_TERMS.has(term) && containsPhrase(terms.slice(index + 1), ["at", ...name]),
        ),
    );
}

function belongsTo(signal: FilterableSignal, { domain, name }: Company): boolean {
  const nameTerms = textTerms(name);

  return (
    isWithinDomain(signal.companyDomain, domain) ||
    (nameTerms.length > 0 &&
      (isNamed(signal.companyName, nameTerms) || worksAt(signal.authorHeadline, nameTerms)))
  );
}

function isSameProfile(left: string | null, right: string | null): boolean {
  if (left === null || right === null) {
    return false;
  }

  const profileUrl = canonicalProfileUrl(left);
  return profileUrl !== null && profileUrl === canonicalProfileUrl(right);
}

function isCompetitorEmployee(
  signal: FilterableSignal,
  competitors: FilterProfile["competitors"],
): boolean {
  return competitors.some(
    ({ domain, linkedinUrl, name }) =>
      isSameProfile(signal.authorProfileUrl, linkedinUrl) ||
      belongsTo(signal, { domain: competitorDomain(domain), name }),
  );
}

function hasExcludedWord(
  { authorHeadline, companyName, text }: FilterableSignal,
  exclusions: readonly string[],
): boolean {
  const fields = [text, authorHeadline ?? "", companyName ?? ""].map(textTerms);
  const phrases = exclusions.map(textTerms);

  return phrases.some((phrase) => fields.some((terms) => containsPhrase(terms, phrase)));
}

function isVendorPromotion({ kind, text }: FilterableSignal): boolean {
  if (!PROMOTABLE_KINDS.has(kind) || text.includes("?")) {
    return false;
  }

  const terms = textTerms(text);
  const matches = PROMOTION_PHRASES.filter((phrase) => containsPhrase(terms, phrase)).length;

  return matches > 1 || (matches === 1 && LINK.test(text));
}

export function findFilterReason(
  signal: FilterableSignal,
  product: FilterProfile,
  postedAfter: Date,
): FilterReason | null {
  if (signal.postedAt < postedAfter) {
    return "too_old";
  }

  if (belongsTo(signal, { domain: competitorDomain(product.url), name: product.name })) {
    return "own_company";
  }

  if (isCompetitorEmployee(signal, product.competitors)) {
    return "competitor_employee";
  }

  if (hasExcludedWord(signal, product.exclusions)) {
    return "excluded_word";
  }

  return isVendorPromotion(signal) ? "vendor_promotion" : null;
}

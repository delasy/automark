import { type Product, type Signal, SignalKind, type SignalSource } from "@huglead/db";
import { isOnDomain } from "@huglead/shared/utils";
import { competitorDomain, containsPhrase, textTerms } from "../fingerprint.js";
import { canonicalProfileUrl } from "../person.js";
import { BUYER_KINDS, BUYER_SOURCES } from "../profile/searches.js";
import { authorWords } from "../sources/engagement.js";
import { companyTerms } from "../targeting/company-name.js";
import { isExcludedCompany, isExcludedWebsite } from "../targeting/exclusions.js";
import { hasTargets, type Targets } from "../targeting/targets.js";
import { jobsIn } from "./headline-jobs.js";
import { isOwnPerson, type OwnPeople } from "./own-people.js";

export type FilterReason =
  | "too_old"
  | "own_company"
  | "competitor_employee"
  | "excluded_word"
  | "job_ad"
  | "vendor_promotion";

export type FilterableSignal = Pick<
  Signal,
  | "authorHeadline"
  | "authorMemberUrl"
  | "authorName"
  | "authorProfileUrl"
  | "companyDomain"
  | "companyName"
  | "kind"
  | "postedAt"
  | "source"
  | "text"
>;

export interface FilterProfile
  extends Pick<Product, "competitors" | "exclusions" | "name" | "url">, Targets {
  ownPeople: OwnPeople;
}

interface Company {
  domain: string | null;
  name: string;
}

const LINK = /:\/\/|www\./i;
const PROMOTABLE_KINDS: ReadonlySet<SignalKind> = new Set([
  SignalKind.asking,
  SignalKind.complaining,
  SignalKind.describing,
  SignalKind.engaging,
  SignalKind.engaging_own,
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

const JOB_AD_KINDS: ReadonlySet<SignalKind> = new Set<SignalKind>(BUYER_KINDS);
const JOB_AD_SOURCES: ReadonlySet<SignalSource> = new Set<SignalSource>(BUYER_SOURCES);
const JOB_HEADLINE =
  /^[^\p{L}\p{N}]*(?:\[(?:hiring|for hire)\\?\]|(?:(?:we(?:['’]?re| are) )?hiring|remote job) *[-:|]|#hiring +\p{L})/iu;
const QUESTION = /\?(?!\w)/;
const BUYER_WORDS =
  / (?:i|im|ive|ill|my|me|mine|myself|we need|we want|ads?|advice|alternatives?|anyone|anything|applicants?|ats|by hand|crms?|recommend\S*|something|spreadsheets?|suggest\S*|templates?|tips|trackers?) /;
const TOOL_REQUEST =
  / (?:(?:better|find|looking for|other|what|which(?! is))(?: \S+){0,4} (?:platforms?|programs?|solutions?|systems?)|(?:a|an|any|better|find|for|needed|new|no|other|our|what|which)(?: \S+){0,4} (?:apps?|software|tools?|way)) /;
const JOB_LINES: ReadonlySet<string> = new Set([
  "about the role",
  "apply now",
  "compensation",
  "employment type",
  "experience",
  "how to apply",
  "job type",
  "key requirements",
  "key responsibilities",
  "location",
  "pay",
  "qualifications",
  "responsibilities",
  "role overview",
  "salary",
  "the role",
  "type",
  "what were looking for",
  "what youll do",
  "who can apply",
  "work mode",
]);
const MIN_JOB_LINES = 3;
const MIN_JOB_AD_LENGTH = 1000;

function isWithinDomain(value: string | null, domain: string | null): boolean {
  const host = competitorDomain(value);
  return host !== null && domain !== null && isOnDomain(host, domain);
}

function isNamed(companyName: string | null, name: readonly string[]): boolean {
  const terms = textTerms(companyName ?? "");
  return terms.length === name.length && containsPhrase(terms, name);
}

function worksAt(headline: string | null, name: readonly string[]): boolean {
  return jobsIn(headline, textTerms).some((job) => containsPhrase(job, ["at", ...name]));
}

function isEmployedBy(headline: string | null, company: string): boolean {
  const name = companyTerms(company);
  const employer = ["at", ...name].join(" ");

  return (
    name.length > 0 &&
    jobsIn(headline, companyTerms).some((job) => job.slice(-name.length - 1).join(" ") === employer)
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
    ({ domain, linkedinUrl, name, xHandle }) =>
      isSameProfile(signal.authorProfileUrl, linkedinUrl) ||
      isSameProfile(
        signal.authorProfileUrl,
        xHandle === null ? null : `https://x.com/${xHandle}`,
      ) ||
      belongsTo(signal, { domain: competitorDomain(domain), name }),
  );
}

function hasExcludedWord(signal: FilterableSignal, exclusions: readonly string[]): boolean {
  const { authorHeadline, companyName } = signal;
  const fields = [authorWords(signal), authorHeadline ?? ""].map(textTerms);

  return (
    exclusions.some(
      (exclusion) =>
        fields.some((terms) => containsPhrase(terms, textTerms(exclusion))) ||
        isEmployedBy(authorHeadline, exclusion),
    ) || isExcludedCompany(companyName, exclusions)
  );
}

function isVendorPromotion(signal: FilterableSignal): boolean {
  const text = authorWords(signal);

  if (!PROMOTABLE_KINDS.has(signal.kind) || text.includes("?")) {
    return false;
  }

  const terms = textTerms(text);
  const matches = PROMOTION_PHRASES.filter((phrase) => containsPhrase(terms, phrase)).length;

  return matches > 1 || (matches === 1 && LINK.test(text));
}

function countJobLines(text: string): number {
  const labels = text.split("\n").map((line) => {
    const [label = ""] = line.split(":", 1);
    return textTerms(label).join(" ");
  });

  return new Set(labels.filter((label) => JOB_LINES.has(label))).size;
}

function mayWantTool(text: string): boolean {
  const words = ` ${textTerms(text).join(" ")} `;
  return QUESTION.test(text) || BUYER_WORDS.test(words) || TOOL_REQUEST.test(words);
}

function readsAsJobAd(rawText: string): boolean {
  const text = rawText.normalize("NFKC");

  return (
    text.length >= MIN_JOB_AD_LENGTH &&
    JOB_HEADLINE.test(text) &&
    countJobLines(text) >= MIN_JOB_LINES &&
    !mayWantTool(text)
  );
}

function isJobAd({ kind, source, text }: FilterableSignal, gradedKind: SignalKind | null): boolean {
  return (
    JOB_AD_SOURCES.has(source) &&
    JOB_AD_KINDS.has(kind) &&
    (gradedKind === SignalKind.hiring || readsAsJobAd(text))
  );
}

export function findFilterReason(
  signal: FilterableSignal,
  product: FilterProfile,
  postedAfter: Date,
  gradedKind: SignalKind | null = null,
): FilterReason | null {
  if (signal.postedAt < postedAfter) {
    return "too_old";
  }

  if (
    belongsTo(signal, { domain: competitorDomain(product.url), name: product.name }) ||
    isOwnPerson(signal, product.ownPeople)
  ) {
    return "own_company";
  }

  if (isCompetitorEmployee(signal, product.competitors)) {
    return "competitor_employee";
  }

  if (
    hasExcludedWord(signal, product.exclusions) ||
    (hasTargets(product) && isExcludedWebsite(signal.companyDomain, product.exclusions))
  ) {
    return "excluded_word";
  }

  if (isJobAd(signal, gradedKind)) {
    return "job_ad";
  }

  return isVendorPromotion(signal) ? "vendor_promotion" : null;
}

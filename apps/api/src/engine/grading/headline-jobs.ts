import { textTerms } from "../fingerprint.js";

interface StatedJob {
  employer: string;
  title: string;
}

function termSet(terms: string): ReadonlySet<string> {
  return new Set(terms.split(" "));
}

const BEFORE_WORDS = /^[^\p{L}\p{N}]+/u;
const HEADLINE_SEPARATORS = /[|,·•\r\n]/;
const JOB_TITLE_TERMS = termSet(
  "account administrator advisor ai and architecture art assistant b2b backend brand business " +
    "buyer channel client cloud co commercial communications community consultant content controller " +
    "coordinator copywriter counsel creative creator customer data deputy development devops " +
    "devrel digital editor enablement enterprise event events experience field finance financial " +
    "founding frontend full fullstack general global go group hr human information " +
    "infrastructure innovation inside insights it joint junior jr key learning legal lifecycle " +
    "machine managing market media ml mobile national of office officer operating organic paid " +
    "partnership partnerships people performance planner planning platform pr principal " +
    "procurement producer program programme project qa quality regional relations reliability " +
    "research resources revenue sales security senior seo site social software solutions sr " +
    "stack staff strategic strategist strategy supply systems talent technical technology test " +
    "the to transformation ui ux user visual web",
);
const NOT_STAFF_TERMS = termSet("ex former formerly previously prev looking trying using");
const TITLE_TERMS = termSet(
  "founder cofounder owner partner president vp svp evp chief ceo cto coo cfo cmo cpo cro ciso " +
    "head director manager lead engineer developer designer architect analyst scientist " +
    "researcher specialist associate representative rep executive recruiter marketer writer " +
    "advocate intern ae sdr bdr csm pm",
);
const JOB_NOUNS = termSet(
  "administrator assistant buyer consultant controller coordinator copywriter counsel editor " +
    "officer planner producer strategist",
);
const FUNCTION_NAMES = termSet(
  "sales marketing product growth engineering design support success operations ops finance",
);
const FUNCTION_TERMS = new Set([...FUNCTION_NAMES, ...termSet("work works working now currently")]);
const NO_JOB_TERMS = termSet(
  "about aspiring at coach coaching for help helping helps i mentor open retired seeking speaker student to we",
);
const NO_EMPLOYER_TERMS = termSet(
  "adviser advisor author b2b b2c board coach confidential consultant creator entrepreneur " +
    "freelance freelancer host investor member mentor saas self speaker startup startups stealth " +
    "various",
);
const NO_EMPLOYER_NAMES = new Set(["all costs", "heart", "home", "large", "night", "scale"]);
const COMPANY_END = /[()[\]/:;–—]|\s[-+]\s/;
const STAFF_PHRASES = ["at", "building", "ceo of", "cto of", "founder of", "owner of"].map(
  textTerms,
);
const NAME_WORD = String.raw`(?=[\p{N}&'’+-]*\p{L})[\p{Lu}\p{Lo}\p{N}][\p{L}\p{M}\p{N}&'’+-]*(?:\.[\p{L}\p{N}]+)*`;
const JOB_AT_EMPLOYER = new RegExp(
  String.raw`^(?<job>[^@]*?)(?:\s[Aa]t\s+|\s*@\s*)` +
    String.raw`(?<employer>${NAME_WORD}(?:\s+(?:(?:&|and|of|the)\s+)?${NAME_WORD}){0,4})` +
    String.raw`\.?\s*(?:$|[()\[\]/:;!?–—→\p{Extended_Pictographic}]|[-+]\s)`,
  "u",
);

function isWorkTerm(term: string): boolean {
  return TITLE_TERMS.has(term) || FUNCTION_TERMS.has(term);
}

function hasNoneOf(terms: readonly string[], unwanted: ReadonlySet<string>): boolean {
  return !terms.some((term) => unwanted.has(term));
}

function piecesOf(headline: string | null): string[] {
  return (headline ?? "").split(HEADLINE_SEPARATORS);
}

export function jobsIn(headline: string | null, termsOf: (piece: string) => string[]): string[][] {
  return piecesOf(headline)
    .map((piece) => termsOf(piece.replaceAll("@", " at ")))
    .filter((terms) => hasNoneOf(terms, NOT_STAFF_TERMS))
    .flatMap((terms) => {
      const job = terms.findIndex(isWorkTerm);
      return job === -1 ? [] : [terms.slice(job)];
    });
}

export function isStaffOf(headline: string | null, company: readonly string[]): boolean {
  const name = company.join(" ");
  const endings = STAFF_PHRASES.map((phrase) => ` ${[...phrase, name].join(" ")}`);

  return piecesOf(headline)
    .flatMap((piece) => piece.split(COMPANY_END))
    .map((piece) => textTerms(piece.replaceAll("@", " at ")))
    .filter((terms) => hasNoneOf(terms, NOT_STAFF_TERMS))
    .map((terms) => terms.join(" "))
    .some(
      (text) =>
        text === name ||
        (!NO_EMPLOYER_NAMES.has(name) && endings.some((ending) => ` ${text}`.endsWith(ending))),
    );
}

function isStatedJob(job: readonly string[]): boolean {
  return (
    hasNoneOf(job, NO_JOB_TERMS) &&
    (job.some((term) => TITLE_TERMS.has(term)) ||
      job.slice(-1).some((term) => isWorkTerm(term) || JOB_NOUNS.has(term)))
  );
}

function isEmployerName(name: readonly string[]): boolean {
  return (
    hasNoneOf(name, NO_EMPLOYER_TERMS) &&
    hasNoneOf(name, TITLE_TERMS) &&
    !NO_EMPLOYER_NAMES.has(name.join(" "))
  );
}

function statedJobIn(headline: string | null): StatedJob | undefined {
  const [first] = piecesOf(headline)
    .filter((piece) => hasNoneOf(textTerms(piece), NOT_STAFF_TERMS))
    .flatMap((piece) => {
      const { employer = "", job = "" } = JOB_AT_EMPLOYER.exec(piece)?.groups ?? {};
      const isStated = isStatedJob(textTerms(job)) && isEmployerName(textTerms(employer));

      return isStated ? [{ employer, title: job }] : [];
    });

  return first;
}

export function statedEmployer(headline: string | null): string | null {
  return statedJobIn(headline)?.employer ?? null;
}

function isTitleTerm(term: string): boolean {
  return TITLE_TERMS.has(term) || JOB_TITLE_TERMS.has(term) || FUNCTION_NAMES.has(term);
}

export function statedJobTitle(headline: string | null): string | null {
  const title = (statedJobIn(headline)?.title ?? "").replace(BEFORE_WORDS, "");
  const terms = textTerms(title);

  return terms.some((term) => TITLE_TERMS.has(term)) && terms.every(isTitleTerm) ? title : null;
}

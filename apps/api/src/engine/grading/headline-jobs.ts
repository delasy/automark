import { textTerms } from "../fingerprint.js";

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
const NAME_WORD = String.raw`[\p{Lu}\p{Lo}\p{N}][\p{L}\p{M}\p{N}&'’+-]*(?:\.[\p{L}\p{N}]+)*`;
const EMPLOYER = new RegExp(
  String.raw`^(?<job>.*?)(?:\s[Aa]t\s+|\s*@\s*)(?<employer>${NAME_WORD}(?:\s+(?:(?:&|of|the)\s+)?${NAME_WORD}){0,4})`,
  "u",
);
const TRAILING_MARKS = /[^\p{L}\p{M}\p{N}]+$/u;

function isStaff(terms: readonly string[]): boolean {
  return !terms.some((term) => NOT_STAFF_TERMS.has(term));
}

function piecesOf(headline: string | null): string[] {
  return (headline ?? "").split(HEADLINE_SEPARATORS);
}

export function jobsIn(headline: string | null, termsOf: (piece: string) => string[]): string[][] {
  return piecesOf(headline)
    .map((piece) => termsOf(piece.replaceAll("@", " at ")))
    .filter(isStaff)
    .flatMap((terms) => {
      const job = terms.findIndex((term) => WORK_TERMS.has(term));
      return job === -1 ? [] : [terms.slice(job)];
    });
}

export function statedEmployer(headline: string | null): string | null {
  const [first = null] = piecesOf(headline)
    .filter((piece) => isStaff(textTerms(piece)))
    .flatMap((piece) => {
      const { employer = "", job = "" } = EMPLOYER.exec(piece)?.groups ?? {};
      return textTerms(job).some((term) => WORK_TERMS.has(term))
        ? [employer.replace(TRAILING_MARKS, "")]
        : [];
    });

  return first;
}

import {
  LeadStatus,
  type LeadWithContext,
  type Product,
  RejectionCode,
  repositories,
} from "@huglead/db";
import { engineConstants } from "../constants.js";
import { containsPhrase, textTerms } from "../fingerprint.js";
import { countryOfName, isTargetedCountry } from "../targeting/countries.js";
import { ANY_INDUSTRY, industriesMeant } from "../targeting/industries.js";
import { cleanUntrustedField } from "../untrusted-text.js";
import { factsOf, isJobTerm, type KnownFacts, placeTerms } from "./known-facts.js";

export type TargetProfile = Pick<
  Product,
  "icp" | "targetIndustries" | "targetLocations" | "targetTitles"
>;

export interface DecidedLeads {
  accepted: LeadWithContext[];
  rejected: LeadWithContext[];
}

interface Lesson {
  code: RejectionCode;
  fact: string;
  fitLoss: number;
}

export interface TurnedDownFor {
  leads: number;
  reason: RejectionCode;
  roles?: string[];
}

export interface RejectionLessons {
  lessons: readonly Lesson[];
  target: TargetProfile;
  turnedDownFor: readonly TurnedDownFor[];
}

const { decidedLeads, fitLossPerRejection, maxFitLoss, minRejections, quotedTerms } =
  engineConstants.rejectionLessons;

const LINKS = /(?:[a-z][a-z\d+.-]{0,30}:\/\/|www\.)\S*/gi;
const UNSPACED_SCRIPT =
  /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}]/u;
const ACCEPTED_STATUSES = [
  LeadStatus.contacted,
  LeadStatus.replied,
  LeadStatus.meeting,
  LeadStatus.won,
];

export async function decidedLeadsOf(productId: string): Promise<DecidedLeads> {
  const listRecent = async (statuses: LeadStatus[]) =>
    repositories.lead.listRecentByStatus({ limit: decidedLeads, productId, statuses });
  const [accepted, rejected] = await Promise.all([
    listRecent(ACCEPTED_STATUSES),
    listRecent([LeadStatus.rejected]),
  ]);

  return { accepted, rejected };
}

function singular(term: string): string {
  return term.replace(/(?<=\p{L}{3})s$/u, "");
}

function meansTarget(
  { targetIndustries, targetLocations }: TargetProfile,
  code: RejectionCode,
  fact: string,
): boolean {
  switch (code) {
    case "wrong_role":
      return false;
    case "wrong_industry":
      return [...industriesMeant(fact)].some(
        (industry) => industry !== ANY_INDUSTRY && targetIndustries.includes(industry),
      );
    case "wrong_location": {
      const country = countryOfName(fact);
      return country !== null && isTargetedCountry(country, targetLocations);
    }
  }
}

function isTargeted(product: TargetProfile, code: RejectionCode, fact: string): boolean {
  const targets: Record<RejectionCode, readonly string[]> = {
    wrong_role: product.targetTitles,
    wrong_industry: product.targetIndustries,
    wrong_location: product.targetLocations,
  };
  const phrase = fact.split(" ").map(singular);
  const termsOf = code === RejectionCode.wrong_location ? placeTerms : textTerms;

  return (
    meansTarget(product, code, fact) ||
    [product.icp, ...targets[code]].some((text) =>
      containsPhrase(termsOf(text).map(singular), phrase),
    )
  );
}

export async function learnFrom(
  product: TargetProfile,
  { accepted, rejected }: DecidedLeads,
): Promise<RejectionLessons> {
  const explained = Map.groupBy(rejected, ({ rejectionCode }) => rejectionCode);
  const reasons = Object.values(RejectionCode).flatMap((code) => {
    const leads = explained.get(code) ?? [];
    return leads.length < minRejections ? [] : [{ code, leads }];
  });

  if (reasons.length === 0) {
    return { lessons: [], target: product, turnedDownFor: [] };
  }

  const facts = await factsOf([...accepted, ...reasons.flatMap(({ leads }) => leads)]);
  const known = (leads: readonly LeadWithContext[]) => {
    const ids = new Set(leads.map(({ id }) => id));
    return [...facts].flatMap(([id, lead]) => (ids.has(id) ? [lead] : []));
  };
  const wanted = known(accepted);

  const learned = reasons.map(({ code, leads }) => {
    const shared = Map.groupBy(
      known(leads).flatMap((lead) => [...lead[code]]),
      (fact) => fact,
    );
    const lessons = [...shared].flatMap(([fact, { length: count }]) =>
      count < minRejections ||
      isTargeted(product, code, fact) ||
      wanted.some((lead) => lead[code].has(fact))
        ? []
        : [{ code, fact, fitLoss: (count - minRejections + 1) * fitLossPerRejection }],
    );
    const roles = lessons
      .filter(({ fact }) => code === RejectionCode.wrong_role && isJobTerm(fact))
      .map(({ fact }) => fact);

    return {
      lessons,
      turnedDownFor: { leads: leads.length, reason: code, ...(roles.length > 0 && { roles }) },
    };
  });

  return {
    lessons: learned.flatMap(({ lessons }) => lessons),
    target: product,
    turnedDownFor: learned.map(({ turnedDownFor }) => turnedDownFor),
  };
}

function isInTargetPlace({ wrong_location: places }: KnownFacts, target: TargetProfile): boolean {
  return [...places].some((place) => isTargeted(target, RejectionCode.wrong_location, place));
}

export function fitLossFor(facts: KnownFacts, { lessons, target }: RejectionLessons): number {
  const shared = lessons.filter(({ code, fact }) => facts[code].has(fact));
  const losses = Object.values(RejectionCode).map((code) =>
    code === RejectionCode.wrong_location && isInTargetPlace(facts, target)
      ? 0
      : Math.max(
          0,
          ...shared.filter((lesson) => lesson.code === code).map(({ fitLoss }) => fitLoss),
        ),
  );

  return Math.min(
    losses.reduce((total, loss) => total + loss, 0),
    maxFitLoss,
  );
}

function noteTerms(text: string | null | undefined): string[] {
  return textTerms(text ?? "").flatMap((term) => (UNSPACED_SCRIPT.test(term) ? [...term] : term));
}

function isQuotedFrom(note: readonly string[], text: string | null | undefined): boolean {
  const terms = noteTerms(text);

  return note.some(
    (_, start) =>
      start + quotedTerms <= note.length &&
      containsPhrase(terms, note.slice(start, start + quotedTerms)),
  );
}

export function founderNotes(rejected: readonly LeadWithContext[]): string[] {
  return rejected.flatMap(({ person, rejectionReason, topSignal }) => {
    const note = cleanUntrustedField(rejectionReason?.replace(LINKS, ""));
    const terms = noteTerms(note);
    const theirWords = [
      topSignal?.text,
      topSignal?.authorName,
      topSignal?.authorHeadline,
      topSignal?.companyName,
      person?.name,
      person?.role,
      person?.company,
      person?.location,
    ];

    return note === null || theirWords.some((text) => isQuotedFrom(terms, text)) ? [] : [note];
  });
}

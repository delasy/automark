import {
  type Company,
  type LeadWithContext,
  RejectionCode,
  repositories,
  type Signal,
} from "@huglead/db";
import { engineConstants } from "../constants.js";
import { companiesOf } from "../enrichment/company.js";
import { textTerms } from "../fingerprint.js";
import { authorProfileUrlOf, personKey } from "../person.js";
import { isStatedFact } from "./lead-score.js";
import { statedDetails, type StatedDetails } from "./stated-details.js";

type Subject = Pick<LeadWithContext, "id" | "person" | "personKey" | "topSignal">;

export type KnownFacts = Readonly<Record<RejectionCode, ReadonlySet<string>>>;

const { maxPlacesPerLocation, maxRoleTerms, maxRolesPerTitle } = engineConstants.rejectionLessons;

const TITLE_SEPARATORS = /[|,;·•\r\n]| [-–—] /;
const PAST_TERMS: ReadonlySet<string> = new Set("ex former formerly previously prev".split(" "));
const LEVEL_TERMS: ReadonlySet<string> = new Set(
  "acting interim junior jr principal senior sr staff".split(" "),
);
const NOTHING_STATED: StatedDetails = { industry: null, location: null };
const PLACE_ALIASES: ReadonlyMap<string, string[]> = new Map([
  ["gb", ["united", "kingdom"]],
  ["uk", ["united", "kingdom"]],
  ["us", ["united", "states"]],
  ["usa", ["united", "states"]],
]);
const JOB_TERMS: ReadonlySet<string> = new Set(
  (
    "accountant advisor adviser analyst architect attorney author banker blogger bookkeeper " +
    "broker ceo cfo chef cmo coach cofounder consultant contractor coo copywriter cpo creator " +
    "cto designer developer doctor editor educator engineer entrepreneur founder freelancer " +
    "influencer instructor intern investor journalist lawyer lecturer marketer mentor nurse " +
    "owner photographer physician podcaster producer professor programmer realtor recruiter " +
    "researcher salesperson scientist sdr seller speaker strategist student teacher trader " +
    "trainer translator tutor volunteer writer"
  ).split(" "),
);

export function isJobTerm(fact: string): boolean {
  return JOB_TERMS.has(fact);
}

function roleTerms(segment: string): string[] {
  const terms = textTerms(segment.replaceAll("@", " at "));
  const employerAt = terms.indexOf("at");
  const role = employerAt === -1 ? terms : terms.slice(0, employerAt);

  return role.some((term) => PAST_TERMS.has(term))
    ? []
    : role.filter((term) => !LEVEL_TERMS.has(term));
}

function rolesIn(title: string | null | undefined): string[] {
  const segments = (title ?? "")
    .split(TITLE_SEPARATORS)
    .map(roleTerms)
    .filter(({ length }) => length > 0);
  const role = segments.find((terms) => terms.some(isJobTerm)) ?? segments[0] ?? [];
  const jobs = role.filter(isJobTerm);

  if (jobs.length > maxRolesPerTitle) {
    return [];
  }

  return role.length > maxRoleTerms ? jobs : [role.join(" "), ...jobs];
}

function phraseOf(text: string | null | undefined): string {
  return textTerms(text ?? "").join(" ");
}

export function placeTerms(text: string): string[] {
  return textTerms(text).flatMap((term) => PLACE_ALIASES.get(term) ?? term);
}

function placesIn(location: string | null | undefined): string[] {
  const places = (location ?? "").split(",");
  return places.length > maxPlacesPerLocation
    ? []
    : places.map((place) => placeTerms(place).join(" "));
}

function toFacts(facts: readonly string[]): ReadonlySet<string> {
  return new Set(facts.filter(Boolean));
}

function knownFacts({ person, topSignal }: Subject, company: Company | undefined): KnownFacts {
  const stated =
    topSignal !== null && isStatedFact(topSignal) ? statedDetails(topSignal) : NOTHING_STATED;
  const home = person?.location ?? stated.location;
  const places = home === null ? [company?.location, company?.country] : [home];

  return {
    wrong_role: toFacts([...rolesIn(person?.role), ...rolesIn(topSignal?.authorHeadline)]),
    wrong_industry: toFacts([company?.industry, stated.industry].map(phraseOf)),
    wrong_location: toFacts(places.flatMap(placesIn)),
  };
}

export async function factsOf(subjects: readonly Subject[]): Promise<Map<string, KnownFacts>> {
  const companies = await companiesOf(subjects);
  return new Map(
    subjects.map((subject) => [subject.id, knownFacts(subject, companies.get(subject.id))]),
  );
}

export async function factsOfAuthors(signals: readonly Signal[]): Promise<Map<string, KnownFacts>> {
  const people = await repositories.person.listByProfileUrls(
    signals.flatMap((signal) => authorProfileUrlOf(signal) ?? []),
  );
  const byUrl = new Map(people.map((person) => [person.profileUrl, person]));

  return factsOf(
    signals.map((signal) => ({
      id: signal.id,
      person: byUrl.get(authorProfileUrlOf(signal) ?? "") ?? null,
      personKey: personKey(signal),
      topSignal: signal,
    })),
  );
}

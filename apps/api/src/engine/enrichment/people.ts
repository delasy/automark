import type { PersonData } from "@huglead/db";
import * as z from "zod";
import { engineConstants } from "../constants.js";
import { canonicalProfileUrl, isPersonProfile } from "../person.js";
import { publicCompetitorDomain } from "../profile/competitors.js";
import { countryName } from "../targeting/countries.js";
import { cleanUntrustedField, cleanUntrustedText, FIELD_MAX_LENGTH } from "../untrusted-text.js";
import type { RecordUsage } from "../usage.js";
import { contextDevClient, maxCredits } from "../vendors/context-dev.js";

export type PersonDetails = Omit<PersonData, "enrichedAt">;

export interface FoundPerson extends PersonDetails {
  companyDomain: string | null;
  profileUrls: string[];
}

export interface PersonClues {
  companyDomain: string | null;
  profileUrl: string;
}

export interface EmployeeResult {
  details: PersonDetails;
  isFounder: boolean;
  profileUrls: string[];
}

interface Place {
  city?: string | null;
  country?: string | null;
  region?: string | null;
}

const EMPLOYEE_SENIORITIES = ["executive", "director"];

const TextSchema = z.string().nullish();

const EmailSchema = z
  .string()
  .transform((email) => cleanUntrustedText(email, Number.POSITIVE_INFINITY))
  .pipe(z.email().max(FIELD_MAX_LENGTH))
  .nullable()
  .default(null)
  .catch(null);

const SearchAnswerSchema = z.object({
  results: z.array(
    z.object({
      name: TextSchema,
      profiles: z.array(z.string()),
      location: z
        .object({ city: TextSchema, region: TextSchema, country_code: TextSchema })
        .nullish(),
      role: z
        .object({ title: TextSchema, company: z.object({ name: TextSchema }).nullish() })
        .nullish(),
      is_founder: z.boolean().nullish(),
    }),
  ),
});

const EnrichAnswerSchema = z.object({
  match: z.discriminatedUnion("status", [
    z.object({ status: z.literal("not_found") }),
    z.object({
      status: z.literal("candidate"),
      score: z.number(),
      person: z.object({
        name: z.object({ full: TextSchema }).nullish(),
        email: EmailSchema,
        location: z
          .object({
            display: TextSchema,
            city: TextSchema,
            region: TextSchema,
            country: TextSchema,
          })
          .nullish(),
        current_role: z
          .object({
            title: TextSchema,
            organization: z.object({ name: TextSchema, domain: TextSchema }).nullish(),
          })
          .nullish(),
        social_urls: z.array(z.string()).catch([]),
      }),
    }),
  ]),
});

type SearchResult = z.infer<typeof SearchAnswerSchema>["results"][number];

function placeName({ city, country, region }: Place): string | null {
  const named = [city, region, countryName(country ?? "")]
    .map(cleanUntrustedField)
    .filter((part) => part !== null);

  return cleanUntrustedField(named.join(", "));
}

function personProfiles(urls: readonly string[]): string[] {
  return urls
    .map(canonicalProfileUrl)
    .filter((url) => url !== null)
    .filter(isPersonProfile);
}

function toEmployee({
  is_founder: isFounder,
  location,
  name,
  profiles,
  role,
}: SearchResult): EmployeeResult {
  return {
    details: {
      company: cleanUntrustedField(role?.company?.name),
      email: null,
      location: placeName({ ...location, country: location?.country_code }),
      name: cleanUntrustedField(name),
      role: cleanUntrustedField(role?.title),
    },
    isFounder: isFounder === true,
    profileUrls: personProfiles(profiles),
  };
}

export async function searchEmployees(
  companyDomain: string,
  recordUsage: RecordUsage,
): Promise<EmployeeResult[]> {
  const { results } = await contextDevClient(recordUsage).request({
    operation: "people.search",
    highestCredits: maxCredits.peopleSearch,
    method: "POST",
    path: "/people/search",
    body: {
      type: "explicit",
      company_domains: [companyDomain],
      seniorities: EMPLOYEE_SENIORITIES,
    },
    schema: SearchAnswerSchema,
  });

  return results.map(toEmployee);
}

export async function lookUpPerson(
  { companyDomain, profileUrl }: PersonClues,
  recordUsage: RecordUsage,
): Promise<FoundPerson | null> {
  const { match } = await contextDevClient(recordUsage).request({
    operation: "people.enrich",
    highestCredits: maxCredits.peopleEnrich,
    method: "POST",
    path: "/people/enrich",
    body: {
      social_urls: [profileUrl],
      company: companyDomain === null ? undefined : { domain: companyDomain },
    },
    schema: EnrichAnswerSchema,
  });

  if (match.status === "not_found" || match.score < engineConstants.personMatchThreshold) {
    return null;
  }

  const { current_role: role, email, location, name, social_urls: socialUrls } = match.person;

  return {
    company: cleanUntrustedField(role?.organization?.name),
    companyDomain: publicCompetitorDomain(role?.organization?.domain ?? ""),
    email,
    location: cleanUntrustedField(location?.display) ?? placeName(location ?? {}),
    name: cleanUntrustedField(name?.full),
    profileUrls: personProfiles(socialUrls),
    role: cleanUntrustedField(role?.title),
  };
}

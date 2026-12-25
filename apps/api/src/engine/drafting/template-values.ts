import type { Company, Person, Signal, UnsentLead } from "@huglead/db";
import type { TemplateVariable } from "@huglead/shared/constants";
import { containsLink } from "@huglead/shared/utils";
import { knownCompanyOf } from "../enrichment/company.js";
import { textTerms } from "../fingerprint.js";
import { statedJobTitle } from "../grading/headline-jobs.js";
import { personNameOf } from "../person-name.js";
import { isLinkedInPerson } from "../person.js";
import { cleanUntrustedField } from "../untrusted-text.js";

type KnownPerson = NonNullable<UnsentLead["person"]>;
type KnownSignal = NonNullable<UnsentLead["topSignal"]>;

export interface TemplateLead {
  person: Pick<Person, keyof KnownPerson> | null;
  personKey: string;
  topSignal: Pick<Signal, keyof KnownSignal> | null;
}

export type TemplateValues = Record<TemplateVariable, string | null>;

const VALUE_MAX_LENGTH = 60;
const NOT_PLAIN = /[{}[\]<>@|•\p{Extended_Pictographic}]/u;
const HAS_LETTER = /\p{L}/u;
const NO_COMPANY = new Set([
  "business owner",
  "confidential",
  "confidential company",
  "freelance",
  "freelancer",
  "independent",
  "independent consultant",
  "n a",
  "na",
  "none",
  "not applicable",
  "not specified",
  "personal",
  "private",
  "private company",
  "retired",
  "self",
  "self employed",
  "selfemployed",
  "startup",
  "stealth",
  "stealth mode",
  "stealth mode startup",
  "stealth startup",
  "student",
  "undisclosed",
  "unemployed",
  "unknown",
  "various",
]);

export function plainValue(value: string | null | undefined): string | null {
  const text = cleanUntrustedField(value)?.replace(/\s+/g, " ") ?? "";
  const isPlain =
    HAS_LETTER.test(text) &&
    text.length <= VALUE_MAX_LENGTH &&
    !NOT_PLAIN.test(text) &&
    !containsLink(text);

  return isPlain ? text : null;
}

function nameIn({ person, personKey, topSignal }: TemplateLead) {
  return personNameOf(
    isLinkedInPerson(person?.profileUrl ?? personKey)
      ? (person?.name ?? topSignal?.authorName)
      : null,
  );
}

function companyIn(lead: TemplateLead, company: Pick<Company, "name"> | undefined): string | null {
  const name = plainValue(knownCompanyOf(lead).name ?? company?.name);
  return name === null || NO_COMPANY.has(textTerms(name).join(" ")) ? null : name;
}

export function templateValuesOf(
  lead: TemplateLead,
  company: Pick<Company, "name"> | undefined,
  senderName: string | null,
): TemplateValues {
  const { first, last } = nameIn(lead);

  return {
    first_name: plainValue(first),
    last_name: plainValue(last),
    company: companyIn(lead, company),
    job_title:
      lead.person?.role == null
        ? plainValue(statedJobTitle(lead.topSignal?.authorHeadline ?? null))
        : plainValue(lead.person.role),
    sender_name: plainValue(senderName),
  };
}

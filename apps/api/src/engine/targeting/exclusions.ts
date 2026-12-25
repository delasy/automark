import { competitorDomain, containsPhrase, textTerms } from "../fingerprint.js";
import { isSameCompanyName } from "./company-name.js";

const WEBSITE = /^(?:https?:\/\/)?([^\s/]+)\/?$/i;

export function isExcludedCompany(name: string | null, exclusions: readonly string[]): boolean {
  const company = name ?? "";
  const terms = textTerms(company);

  return exclusions.some(
    (exclusion) =>
      containsPhrase(terms, textTerms(exclusion)) || isSameCompanyName(company, exclusion),
  );
}

export function isExcludedWebsite(website: string | null, exclusions: readonly string[]): boolean {
  const domain = competitorDomain(website);

  return (
    domain !== null &&
    exclusions.some(
      (exclusion) => competitorDomain(WEBSITE.exec(exclusion.trim())?.[1] ?? null) === domain,
    )
  );
}

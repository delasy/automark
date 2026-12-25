import type { LeadWithContext } from "@huglead/db";
import { competitorDomain } from "../fingerprint.js";
import { isCompanyKey, isPersonProfile } from "../person.js";

type LeadAuthor = Pick<LeadWithContext, "personKey" | "topSignal">;

export function companyDomainOf({ topSignal }: Pick<LeadAuthor, "topSignal">): string | null {
  return competitorDomain(topSignal?.companyDomain ?? "");
}

export function employerToAsk({ personKey, topSignal }: LeadAuthor): string | null {
  return isCompanyKey(personKey) ? companyDomainOf({ topSignal }) : null;
}

export function hasProfileToFind(lead: LeadAuthor): boolean {
  return isPersonProfile(lead.personKey) || employerToAsk(lead) !== null;
}

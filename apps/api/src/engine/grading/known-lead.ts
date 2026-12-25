import { type LeadWithContext, repositories, type Signal, SignalKind } from "@huglead/db";
import { knownCompanyOf } from "../enrichment/company.js";
import { isLinkedInPerson, personKey } from "../person.js";
import { isSameCompanyName } from "../targeting/company-name.js";

function isUnderOneOf(
  { person, personKey: key }: LeadWithContext,
  profiles: readonly string[],
): boolean {
  return profiles.includes(key) || (person !== null && profiles.includes(person.profileUrl));
}

function haveSameEmployer(lead: LeadWithContext, signal: Signal): boolean {
  const employer = knownCompanyOf(lead).name;
  const stated = knownCompanyOf({ person: null, personKey: "", topSignal: signal }).name;

  return employer !== null && stated !== null && isSameCompanyName(employer, stated);
}

export async function knownPersonKey(productId: string, signal: Signal): Promise<string> {
  const key = personKey(signal);
  const name = signal.kind === SignalKind.engaging_own ? signal.authorName : null;
  const profiles = isLinkedInPerson(key)
    ? await repositories.signal.listConnectedProfileUrls(key)
    : [key];

  if (profiles.length === 1 && name === null) {
    return key;
  }

  const leads = await repositories.lead.listByIdentity({ name, productId, profileUrls: profiles });
  const known =
    leads.find((lead) => lead.personKey === key) ??
    leads.find((lead) => isUnderOneOf(lead, profiles)) ??
    leads.find((lead) => haveSameEmployer(lead, signal));

  return known?.personKey ?? key;
}

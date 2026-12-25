import { repositories, type Signal } from "@huglead/db";
import { textTerms } from "../fingerprint.js";
import { hasSameWords, lookUpCompanyDomain } from "../profile/competitors.js";
import { isStatedFact } from "./lead-score.js";

type FindDomain = (name: string) => Promise<string | null>;

export function companyLookup(productId: string): FindDomain {
  const domains = new Map<string, Promise<string | null>>();

  return async (name) => {
    const key = textTerms(name).join(" ");
    const domain = domains.get(key) ?? lookUpCompanyDomain(name, productId);

    domains.set(key, domain);
    return domain;
  };
}

export async function nameCompany(
  signal: Signal,
  companyName: string | null,
  findDomain: FindDomain,
): Promise<Signal> {
  if (companyName === null || signal.companyDomain !== null) {
    return signal;
  }

  const known = (await repositories.signal.findByIds([signal.id])).find(
    (stored) =>
      stored.companyDomain !== null ||
      (!isStatedFact(stored) && hasSameWords(stored.companyName ?? "", companyName)),
  );

  if (known !== undefined) {
    return known;
  }

  const company = { companyDomain: await findDomain(companyName), companyName };
  await repositories.signal.nameCompany(signal.id, company);

  return { ...signal, ...company };
}

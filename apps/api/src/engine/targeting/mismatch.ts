import type { Company, Person, Product } from "@huglead/db";
import { ANY_COMPANY_TYPE, companyTypesMeant, sizeRange } from "./company-facts.js";
import { countryOfField, countryOfPlace, isTargetedCountry } from "./countries.js";
import { isExcludedCompany, isExcludedWebsite } from "./exclusions.js";
import { ANY_INDUSTRY, industriesMeant } from "./industries.js";
import { hasTargets, type Targets } from "./targets.js";

export type TargetedProduct = Pick<Product, "exclusions"> & Targets;

type CompanyFacts = Pick<
  Company,
  "country" | "domain" | "industry" | "location" | "name" | "size" | "type"
>;

export interface LookedUpFacts {
  company: CompanyFacts | undefined;
  person: Pick<Person, "location"> | null;
}

function countryOfCompany({ country, location }: CompanyFacts): string | null {
  const stated = countryOfField(country);
  const place = countryOfPlace(location);

  return stated === null || place === null || stated === place ? (stated ?? place) : null;
}

function isElsewhere(
  { company, person }: LookedUpFacts,
  { targetLocations }: TargetedProduct,
): boolean {
  const countries = [
    countryOfPlace(person?.location ?? null),
    company === undefined ? null : countryOfCompany(company),
  ].filter((country) => country !== null);

  return (
    targetLocations.length > 0 &&
    countries.length > 0 &&
    !countries.some((country) => isTargetedCountry(country, targetLocations))
  );
}

function isOutside<T extends string>(
  meant: Iterable<T>,
  chosen: readonly string[],
  any: T,
): boolean {
  const meanings = [...meant];

  return (
    chosen.length > 0 &&
    meanings.length > 0 &&
    ![...meanings, any].some((meaning) => chosen.includes(meaning))
  );
}

function isOtherSize({ size }: CompanyFacts, { targetCompanySizes }: TargetedProduct): boolean {
  const range = sizeRange(size);
  const bands = targetCompanySizes.flatMap((band) => sizeRange(band) ?? []);

  return (
    range !== null &&
    bands.length > 0 &&
    !bands.some(({ max, min }) => range.min <= max && range.max >= min)
  );
}

function isExcluded({ domain, name }: CompanyFacts, { exclusions }: TargetedProduct): boolean {
  return isExcludedWebsite(domain, exclusions) || isExcludedCompany(name, exclusions);
}

export function isMismatch(facts: LookedUpFacts, product: TargetedProduct): boolean {
  const { company } = facts;

  if (!hasTargets(product)) {
    return false;
  }

  return (
    isElsewhere(facts, product) ||
    (company !== undefined &&
      (isOutside(industriesMeant(company.industry), product.targetIndustries, ANY_INDUSTRY) ||
        isOutside(companyTypesMeant(company.type), product.targetCompanyTypes, ANY_COMPANY_TYPE) ||
        isOtherSize(company, product) ||
        isExcluded(company, product)))
  );
}

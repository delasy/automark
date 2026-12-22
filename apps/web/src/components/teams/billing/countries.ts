import { billingCountryCodes } from "@automark/shared/constants";

export interface Country {
  code: string;
  name: string;
}

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

function toCountry(code: string): Country {
  try {
    return { code, name: regionNames.of(code) ?? code };
  } catch {
    return { code, name: code };
  }
}

export const COUNTRIES: readonly Country[] = billingCountryCodes
  .map(toCountry)
  .sort((a, b) => a.name.localeCompare(b.name));

const NAME_BY_CODE = new Map(COUNTRIES.map((country) => [country.code, country.name]));

export function countryName(code: string): string | undefined {
  return NAME_BY_CODE.get(code.toUpperCase());
}

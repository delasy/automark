import { targetCountries, targetRegions, type companySizes } from "@huglead/shared/constants";

const COUNTRY_CODES: ReadonlyMap<string, string> = new Map(
  targetCountries.map(({ code, name }) => [name, code.toLowerCase()]),
);

const SHORT_NAMES: ReadonlyMap<string, string> = new Map([
  ["United Arab Emirates", "uae"],
  ["United Kingdom", "uk"],
  ["United States", "usa"],
]);

const REGIONS: ReadonlySet<string> = new Set(targetRegions);

const NUMBER = /\d+/g;

export function companySizeLabel(size: (typeof companySizes)[number]): string {
  return size
    .replace(NUMBER, (digits) => Number(digits).toLocaleString("en-US"))
    .replace("-", "\u2013");
}

export function matchesPlace(place: string, needle: string): boolean {
  return (
    ` ${place.toLowerCase()}`.includes(` ${needle}`) ||
    COUNTRY_CODES.get(place) === needle ||
    SHORT_NAMES.get(place) === needle
  );
}

export function isRegion(place: string): boolean {
  return REGIONS.has(place);
}

import type { companyTypes } from "@huglead/shared/constants";
import { plainKey } from "./plain-key.js";

export type CompanyType = (typeof companyTypes)[number];

export interface SizeRange {
  max: number;
  min: number;
}

export const ANY_COMPANY_TYPE: CompanyType = "Other";

const PRIVATE: readonly CompanyType[] = ["Private company", "Startup", "Education"];
const PUBLIC: readonly CompanyType[] = ["Public company", "Education"];
const NONPROFIT: readonly CompanyType[] = ["Nonprofit", "Education"];
const GOVERNMENT: readonly CompanyType[] = ["Government", "Education"];
const EDUCATION: readonly CompanyType[] = [
  "Education",
  "Private company",
  "Nonprofit",
  "Government",
];

const VENDOR_TYPES: ReadonlyMap<string, readonly CompanyType[]> = new Map([
  ["private company", PRIVATE],
  ["privately held", PRIVATE],
  ["privately held company", PRIVATE],
  ["public company", PUBLIC],
  ["publicly traded", PUBLIC],
  ["publicly traded company", PUBLIC],
  ["non profit", NONPROFIT],
  ["non profit organization", NONPROFIT],
  ["nonprofit", NONPROFIT],
  ["nonprofit organization", NONPROFIT],
  ["government", GOVERNMENT],
  ["government agency", GOVERNMENT],
  ["education", EDUCATION],
  ["educational", EDUCATION],
  ["educational institution", EDUCATION],
]);

const SIZE =
  /^(\d{1,3}(?:,\d{3})+|\d{1,7})(?:(\+)| ?[-_–—] ?(\d{1,3}(?:,\d{3})+|\d{1,7}))?(?: employees)?$/i;

function countOf(digits: string): number {
  return Number(digits.replaceAll(",", ""));
}

export function companyTypesMeant(type: string | null): readonly CompanyType[] {
  return VENDOR_TYPES.get(plainKey(type ?? "")) ?? [];
}

export function sizeRange(text: string | null): SizeRange | null {
  const [, from, plus, to] = SIZE.exec((text ?? "").trim()) ?? [];

  if (from === undefined) {
    return null;
  }

  const min = countOf(from);
  const max = to === undefined ? min : countOf(to);

  if (plus !== undefined) {
    return { max: Number.POSITIVE_INFINITY, min };
  }

  return max >= min && max > 0 ? { max, min } : null;
}

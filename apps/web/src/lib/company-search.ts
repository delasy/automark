import type { CompanyMatchDto, CompanySearchDto } from "@huglead/shared/dtos";
import { companyAddress } from "@huglead/shared/utils";
import { CompanySearchQuerySchema } from "@huglead/shared/validators";

type RefusalReason = Extract<CompanySearchDto, { status: "refused" }>["reason"];

export type CompanySearchState =
  | { companies: CompanyMatchDto[]; status: "found" }
  | { reason: RefusalReason | "failed" | "offline"; status: "stopped" }
  | { status: "idle" }
  | { status: "searching" };

const NOT_WORKING = "Search isn't working right now.";

const STOPPED_TEXT: Readonly<
  Record<Extract<CompanySearchState, { status: "stopped" }>["reason"], string>
> = {
  failed: NOT_WORKING,
  limit_reached: "You've reached the search limit.",
  not_allowed: "You can't search here.",
  offline: "You're offline.",
  unavailable: NOT_WORKING,
};

export function companySearchQuery(text: string): string | null {
  return companyAddress(text) === null
    ? (CompanySearchQuerySchema.safeParse({ query: text }).data?.query ?? null)
    : null;
}

export function companyPageText(search: CompanySearchState): string | null {
  switch (search.status) {
    case "searching":
      return "Searching\u2026";
    case "idle":
      return null;
    case "stopped":
      return `${STOPPED_TEXT[search.reason]} Paste its LinkedIn page.`;
    case "found":
      return search.companies.length === 0
        ? "No company found on LinkedIn. Paste its LinkedIn page."
        : null;
  }
}

export function companySearchText(search: CompanySearchState): string | null {
  switch (search.status) {
    case "idle":
      return null;
    case "searching":
      return "Searching\u2026";
    case "stopped":
      return `${STOPPED_TEXT[search.reason]} You can still add it.`;
    case "found":
      return search.companies.length === 0 ? "No company found on LinkedIn." : null;
  }
}

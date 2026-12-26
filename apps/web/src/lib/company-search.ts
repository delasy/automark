import type { CompanySearchDto, CompanyXAccountDto } from "@huglead/shared/dtos";
import { companyAddress } from "@huglead/shared/utils";
import { CompanySearchQuerySchema } from "@huglead/shared/validators";

export type LookupRefusal = Extract<CompanySearchDto, { status: "refused" }>;

export type Unanswered =
  | { reason: LookupRefusal["reason"] | "failed" | "offline"; status: "stopped" }
  | { status: "searching" };

export type CompanySearchResult = Extract<CompanySearchDto, { status: "found" }>;

export type XAccountResult = Extract<CompanyXAccountDto, { status: "found" }>;

export type CompanySearchState = CompanySearchResult | Unanswered | { status: "idle" };

export type XAccountSearchState = Unanswered | XAccountResult | { status: "idle" };

interface LookupResult<Found> {
  data: Found | LookupRefusal | undefined;
  fetchStatus: "fetching" | "idle" | "paused";
  isError: boolean;
}

const NOT_WORKING = "Search isn't working right now.";

const STOPPED_TEXT: Readonly<Record<Extract<Unanswered, { status: "stopped" }>["reason"], string>> =
  {
    failed: NOT_WORKING,
    limit_reached: "You've reached the search limit.",
    not_allowed: "You can't search here.",
    offline: "You're offline.",
    unavailable: NOT_WORKING,
  };

export function lookupState<Found extends { status: "found" }>({
  data,
  fetchStatus,
  isError,
}: LookupResult<Found>): Found | Unanswered {
  if (isError) {
    return { reason: "failed", status: "stopped" };
  }

  if (data === undefined) {
    return fetchStatus === "paused"
      ? { reason: "offline", status: "stopped" }
      : { status: "searching" };
  }

  return data.status === "refused" ? { reason: data.reason, status: "stopped" } : data;
}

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

export function xAccountText(search: XAccountSearchState): string | null {
  switch (search.status) {
    case "idle":
      return null;
    case "searching":
      return "Looking for its X account\u2026";
    case "stopped":
      return STOPPED_TEXT[search.reason];
    case "found":
      return search.xHandle === null ? "No X account found." : null;
  }
}

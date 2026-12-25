import { httpStatus } from "@huglead/shared/constants";
import { createServerApiClient } from "../lib/api-client";
import { ApiError, unwrapJson } from "../lib/api-response";
import { reportError } from "../lib/error-reporting";

type OrganizationMembership = "member" | "not-member" | "undecided";

function isExpectedUndecidedLookup(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === httpStatus.UNAUTHORIZED ||
      error.status === httpStatus.FORBIDDEN ||
      error.status === httpStatus.TOO_MANY_REQUESTS)
  );
}

export async function lookUpOrganizationMembership(
  cookie: string | null,
  organizationSlug: string,
): Promise<OrganizationMembership> {
  const apiClient = createServerApiClient(cookie);

  try {
    const body = await unwrapJson(
      () => apiClient.api.organizations.membership.$get({ query: { slug: organizationSlug } }),
      "Failed to check organization membership",
    );
    return body.data.member ? "member" : "not-member";
  } catch (error) {
    if (!isExpectedUndecidedLookup(error)) {
      reportError(error, { extra: { phase: "organization_route_guard" } });
    }

    return "undecided";
  }
}

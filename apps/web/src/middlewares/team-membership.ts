import { httpStatus } from "@automark/shared/constants";
import { createServerApiClient } from "../lib/api-client";
import { ApiError, unwrapJson } from "../lib/api-response";
import { reportError } from "../lib/error-reporting";

type TeamMembership = "member" | "not-member" | "undecided";

function isExpectedUndecidedLookup(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === httpStatus.UNAUTHORIZED ||
      error.status === httpStatus.FORBIDDEN ||
      error.status === httpStatus.TOO_MANY_REQUESTS)
  );
}

export async function lookUpTeamMembership(
  cookie: string | null,
  teamSlug: string,
): Promise<TeamMembership> {
  const apiClient = createServerApiClient(cookie);

  try {
    const body = await unwrapJson(
      () => apiClient.api.teams.membership.$get({ query: { slug: teamSlug } }),
      "Failed to check team membership",
    );
    return body.data.member ? "member" : "not-member";
  } catch (error) {
    if (!isExpectedUndecidedLookup(error)) {
      reportError(error, { extra: { phase: "team_route_guard" } });
    }

    return "undecided";
  }
}

import type { RpcClient } from "@automark/rpc";
import { httpStatus, routes } from "@automark/shared/constants";
import { cookies } from "next/headers";
import { createServerApiClient } from "../lib/api-client";
import { ApiError, unwrapJson } from "../lib/api-response";
import { reportError } from "../lib/error-reporting";

async function fetchLastTeamRoute(apiClient: RpcClient): Promise<string> {
  try {
    const body = await unwrapJson(
      () => apiClient.api.teams.last.$get(),
      "Failed to resolve last team",
    );

    const { team } = body.data;
    return team === null ? routes.onboarding : routes.teamHome(team.slug);
  } catch (error) {
    if (
      error instanceof ApiError &&
      (error.status === httpStatus.UNAUTHORIZED || error.status === httpStatus.FORBIDDEN)
    ) {
      return routes.onboarding;
    }

    throw error;
  }
}

export async function resolveLastTeamRoute(): Promise<string> {
  const apiClient = createServerApiClient((await cookies()).toString());

  return fetchLastTeamRoute(apiClient).catch((error: unknown) => {
    reportError(error, { extra: { phase: "resolve_last_team", attempt: 1 } });
    return fetchLastTeamRoute(apiClient);
  });
}

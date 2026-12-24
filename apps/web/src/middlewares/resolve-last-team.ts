import type { RpcClient } from "@huglead/rpc";
import { httpStatus, routes } from "@huglead/shared/constants";
import type { TeamDto } from "@huglead/shared/dtos";
import { cookies } from "next/headers";
import { createServerApiClient } from "../lib/api-client";
import { ApiError, unwrapJson } from "../lib/api-response";
import { reportError } from "../lib/error-reporting";
import { inAppConnectRoute, landingRoute } from "../lib/landing-route";

async function fetchLastTeam(apiClient: RpcClient): Promise<TeamDto | null> {
  const body = await unwrapJson(
    () => apiClient.api.teams.last.$get(),
    "Failed to resolve last team",
  );

  return body.data.team;
}

function isRefusedSession(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === httpStatus.UNAUTHORIZED || error.status === httpStatus.FORBIDDEN)
  );
}

async function fetchLastTeamRoute(apiClient: RpcClient): Promise<string> {
  try {
    return landingRoute(await fetchLastTeam(apiClient));
  } catch (error) {
    if (isRefusedSession(error)) {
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

export async function resolveInAppConnectRoute(): Promise<string | null> {
  const apiClient = createServerApiClient((await cookies()).toString());

  try {
    return inAppConnectRoute(await fetchLastTeam(apiClient));
  } catch (error) {
    if (!isRefusedSession(error)) {
      reportError(error, { extra: { phase: "resolve_in_app_connect" } });
    }

    return null;
  }
}

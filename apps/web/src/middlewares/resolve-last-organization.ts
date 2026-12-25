import type { RpcClient } from "@huglead/rpc";
import { httpStatus, routes } from "@huglead/shared/constants";
import type { OrganizationDto } from "@huglead/shared/dtos";
import { cookies } from "next/headers";
import { createServerApiClient } from "../lib/api-client";
import { ApiError, unwrapJson } from "../lib/api-response";
import { reportError } from "../lib/error-reporting";
import { inAppConnectRoute, landingRoute } from "../lib/landing-route";

async function fetchLastOrganization(apiClient: RpcClient): Promise<OrganizationDto | null> {
  const body = await unwrapJson(
    () => apiClient.api.organizations.last.$get(),
    "Failed to resolve last organization",
  );

  return body.data.organization;
}

function isRefusedSession(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === httpStatus.UNAUTHORIZED || error.status === httpStatus.FORBIDDEN)
  );
}

async function fetchLastOrganizationRoute(apiClient: RpcClient): Promise<string> {
  try {
    return landingRoute(await fetchLastOrganization(apiClient));
  } catch (error) {
    if (isRefusedSession(error)) {
      return routes.onboarding;
    }

    throw error;
  }
}

export async function resolveLastOrganizationRoute(): Promise<string> {
  const apiClient = createServerApiClient((await cookies()).toString());

  return fetchLastOrganizationRoute(apiClient).catch((error: unknown) => {
    reportError(error, { extra: { phase: "resolve_last_organization", attempt: 1 } });
    return fetchLastOrganizationRoute(apiClient);
  });
}

export async function resolveInAppConnectRoute(): Promise<string | null> {
  const apiClient = createServerApiClient((await cookies()).toString());

  try {
    return inAppConnectRoute(await fetchLastOrganization(apiClient));
  } catch (error) {
    if (!isRefusedSession(error)) {
      reportError(error, { extra: { phase: "resolve_in_app_connect" } });
    }

    return null;
  }
}

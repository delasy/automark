import { routes } from "@huglead/shared/constants";
import type { OrganizationDto } from "@huglead/shared/dtos";

type LandingOrganization = Pick<OrganizationDto, "accessState" | "onboardingRequired" | "slug">;
type ConnectOrganization = Pick<LandingOrganization, "onboardingRequired" | "slug">;

export function landingRoute(
  organization: LandingOrganization | null,
  returnPath?: string | null,
): string {
  if (organization === null || organization.onboardingRequired) {
    return routes.onboarding;
  }

  return organization.accessState === "restricted"
    ? routes.organizationBilling(organization.slug)
    : (returnPath ?? routes.organizationConnect(organization.slug));
}

export function inAppConnectRoute(organization: ConnectOrganization | null): string | null {
  return organization === null || organization.onboardingRequired
    ? null
    : routes.organizationConnect(organization.slug);
}

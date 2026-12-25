import type {
  OrganizationAccessProjection,
  OrganizationMembershipAccess,
  OrganizationWithViewerRole,
} from "@huglead/db";
import type { OrganizationPlanService } from "../../src/services/organization-plan.service.js";

export async function actualOrganizationPlanService(): Promise<OrganizationPlanService> {
  const planServiceModule = await import("../../src/services/organization-plan.service.js");
  return new planServiceModule.OrganizationPlanService();
}

export function paidOrganizationAccess(organizationId: string): OrganizationAccessProjection {
  return { id: organizationId, subscription: { plan: "organization", status: "active" } };
}

export function lapsedOrganizationAccess(organizationId: string): OrganizationAccessProjection {
  return {
    ...paidOrganizationAccess(organizationId),
    subscription: { plan: "organization", status: "canceled" },
  };
}

export function withPaidAccess(
  organization: OrganizationWithViewerRole,
): OrganizationMembershipAccess {
  return { organization, access: paidOrganizationAccess(organization.id) };
}

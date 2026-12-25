import { isPossibleOrganizationSlug } from "@huglead/shared/validators";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { lookUpOrganizationMembership } from "./organization-membership";

export async function withOrganizationSlug(organizationSlug: string): Promise<void> {
  if (!isPossibleOrganizationSlug(organizationSlug)) {
    notFound();
  }

  if (
    (await lookUpOrganizationMembership((await cookies()).toString(), organizationSlug)) ===
    "not-member"
  ) {
    notFound();
  }
}

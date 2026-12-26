import { SETUP_GUIDE_URL } from "@huglead/shared/constants";
import type { OrganizationDto } from "@huglead/shared/dtos";

export function setupPrompt(organization?: Pick<OrganizationDto, "name" | "slug">): string {
  const task =
    organization === undefined
      ? "Set up Huglead for me"
      : `Set up ${organization.name} (${organization.slug}) on Huglead for me`;

  return `${task}: read ${SETUP_GUIDE_URL} and follow it.`;
}

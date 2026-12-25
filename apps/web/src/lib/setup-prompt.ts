import { SETUP_GUIDE_URL } from "@huglead/shared/constants";

export function setupPrompt(organizationSlug: string | null = null): string {
  const task =
    organizationSlug === null
      ? "Set up Huglead for me"
      : `Set up ${organizationSlug} on Huglead for me`;

  return `${task}: read ${SETUP_GUIDE_URL} and follow it.`;
}

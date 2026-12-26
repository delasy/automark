import type { OrganizationDto } from "@huglead/shared/dtos";
import { websiteHost } from "./company-profile-form";

interface ConnectedOrganization extends Pick<OrganizationDto, "name" | "onboardingRequired"> {
  isOnlyOne: boolean;
  website: string | null;
}

export function connectPrompt({
  isOnlyOne,
  name,
  onboardingRequired,
  website,
}: ConnectedOrganization): string {
  if (onboardingRequired) {
    return `Set up Huglead for ${website === null ? "my company" : websiteHost(website)}.`;
  }

  return isOnlyOne
    ? "Show me today's leads from Huglead."
    : `Show me today's leads for ${name} from Huglead.`;
}

import type { OrganizationDto } from "@huglead/shared/dtos";
import { Chip } from "@huglead/ui";

interface OrganizationAccessChipProps {
  organization: Pick<OrganizationDto, "accessState" | "onboardingRequired">;
}

export function OrganizationAccessChip({ organization }: Readonly<OrganizationAccessChipProps>) {
  if (organization.onboardingRequired) {
    return <Chip>Not finished</Chip>;
  }

  return organization.accessState === "restricted" ? <Chip>Restricted</Chip> : null;
}

import type { OrganizationAccessStateDto } from "@huglead/shared/dtos";
import { Chip } from "@huglead/ui";

interface OrganizationAccessChipProps {
  accessState: OrganizationAccessStateDto;
}

export function OrganizationAccessChip({ accessState }: Readonly<OrganizationAccessChipProps>) {
  return accessState === "restricted" ? <Chip>Restricted</Chip> : null;
}

import type { TeamAccessStateDto } from "@huglead/shared/dtos";
import { Chip } from "@huglead/ui";

interface TeamAccessChipProps {
  accessState: TeamAccessStateDto;
}

export function TeamAccessChip({ accessState }: Readonly<TeamAccessChipProps>) {
  return accessState === "restricted" ? <Chip>Restricted</Chip> : null;
}

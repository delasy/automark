import type { TeamAccessStateDto } from "@automark/shared/dtos";
import { Chip } from "@automark/ui";

interface TeamAccessChipProps {
  accessState: TeamAccessStateDto;
}

export function TeamAccessChip({ accessState }: Readonly<TeamAccessChipProps>) {
  return accessState === "restricted" ? <Chip>Restricted</Chip> : null;
}

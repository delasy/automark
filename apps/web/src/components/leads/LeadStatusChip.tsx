import type { LeadHeadDto } from "@huglead/shared/dtos";
import { Chip } from "@huglead/ui";
import { leadStatusColors, leadStatusLabels } from "../../lib/lead-labels";

interface LeadStatusChipProps {
  lead: Pick<LeadHeadDto, "lacksContact" | "status">;
}

export function LeadStatusChip({ lead: { lacksContact, status } }: Readonly<LeadStatusChipProps>) {
  if (status === "ready" && lacksContact) {
    return <Chip>No contact</Chip>;
  }

  return <Chip color={leadStatusColors[status]}>{leadStatusLabels[status]}</Chip>;
}

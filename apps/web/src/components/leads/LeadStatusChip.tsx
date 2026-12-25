import type { LeadStatus } from "@huglead/shared/dtos";
import { Chip } from "@huglead/ui";
import { leadStatusColors, leadStatusLabels } from "../../lib/lead-labels";

interface LeadStatusChipProps {
  status: LeadStatus;
}

export function LeadStatusChip({ status }: Readonly<LeadStatusChipProps>) {
  return <Chip color={leadStatusColors[status]}>{leadStatusLabels[status]}</Chip>;
}

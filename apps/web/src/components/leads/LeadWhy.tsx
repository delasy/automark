import type { LeadDetailsDto } from "@huglead/shared/dtos";
import { Text } from "@huglead/ui";
import { signalLabel } from "../../lib/lead-labels";
import { LeadPanelSection } from "./LeadPanelSection";

interface LeadWhyProps {
  lead: Pick<LeadDetailsDto, "signals" | "whyNow">;
}

export function LeadWhy({ lead: { signals, whyNow } }: Readonly<LeadWhyProps>) {
  const [newest] = signals;
  const reason = whyNow ?? (newest === undefined ? null : signalLabel(newest));

  if (reason === null) {
    return null;
  }

  return (
    <LeadPanelSection title="Why this lead">
      <Text className="text-card/5.5 wrap-anywhere">{reason}</Text>
    </LeadPanelSection>
  );
}

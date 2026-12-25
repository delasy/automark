import type { LeadDetailsDto } from "@huglead/shared/dtos";
import { Text } from "@huglead/ui";
import { signalLabel, UNKNOWN } from "../../lib/lead-labels";
import { LeadPanelSection } from "./LeadPanelSection";

interface LeadWhyProps {
  lead: Pick<LeadDetailsDto, "signals" | "whyNow">;
}

export function LeadWhy({ lead: { signals, whyNow } }: Readonly<LeadWhyProps>) {
  const [newest] = signals;

  return (
    <LeadPanelSection title="Why this lead">
      <Text className="text-card/5.5 wrap-anywhere">
        {whyNow ?? (newest === undefined ? UNKNOWN : signalLabel(newest))}
      </Text>
    </LeadPanelSection>
  );
}

import { cn } from "@huglead/ui";
import { AccountSection } from "../../account/AccountSection";
import { SectionPanel } from "../../account/SectionPanel";
import { FieldSkeleton } from "../../forms/FieldSkeleton";

export function CompetitorsSkeleton() {
  return (
    <SectionPanel>
      <AccountSection title="Who to watch">
        <FieldSkeleton />
        <FieldSkeleton className={cn("h-28 max-sm:h-28")} />
      </AccountSection>
    </SectionPanel>
  );
}

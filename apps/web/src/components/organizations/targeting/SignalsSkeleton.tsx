import { cn } from "@huglead/ui";
import { AccountSection } from "../../account/AccountSection";
import { SectionPanel } from "../../account/SectionPanel";
import { FieldSkeleton } from "../../forms/FieldSkeleton";

export function SignalsSkeleton() {
  return (
    <SectionPanel>
      <AccountSection title="Buying moments">
        <FieldSkeleton className={cn("h-72 max-sm:h-88")} />
      </AccountSection>
      <AccountSection title="Keywords">
        <FieldSkeleton />
      </AccountSection>
    </SectionPanel>
  );
}

import { cn } from "@huglead/ui";
import { AccountSection } from "../../account/AccountSection";
import { SectionPanel } from "../../account/SectionPanel";
import { FieldSkeleton } from "../../forms/FieldSkeleton";

export function GoalsSkeleton() {
  return (
    <SectionPanel>
      <AccountSection title="Messages">
        <FieldSkeleton className={cn("h-33")} />
        <FieldSkeleton className={cn("h-33 sm:h-16")} />
      </AccountSection>
      <AccountSection title="Pain points">
        <FieldSkeleton />
      </AccountSection>
    </SectionPanel>
  );
}

import { cn } from "@huglead/ui";
import { AccountSection } from "../../account/AccountSection";
import { SectionPanel } from "../../account/SectionPanel";
import { FieldSkeleton } from "../../forms/FieldSkeleton";

export function MessagesSkeleton() {
  return (
    <SectionPanel>
      <AccountSection title="How messages are written">
        <FieldSkeleton className={cn("h-33")} />
      </AccountSection>
    </SectionPanel>
  );
}

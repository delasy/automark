import { AccountSection } from "../../account/AccountSection";
import { SectionPanel } from "../../account/SectionPanel";
import { FieldSkeleton } from "../../forms/FieldSkeleton";

export function TargetingSkeleton() {
  return (
    <SectionPanel>
      <AccountSection title="Who to look for">
        <FieldSkeleton />
        <FieldSkeleton />
        <FieldSkeleton />
      </AccountSection>
      <AccountSection title="Companies">
        <FieldSkeleton />
        <FieldSkeleton />
      </AccountSection>
      <AccountSection title="Who to skip">
        <FieldSkeleton />
      </AccountSection>
    </SectionPanel>
  );
}

import { AccountSection } from "../../account/AccountSection";
import { SectionPanel } from "../../account/SectionPanel";
import { FieldSkeleton } from "../../forms/FieldSkeleton";

export function SocialAccountsSkeleton() {
  return (
    <SectionPanel>
      <AccountSection title="Company">
        <FieldSkeleton />
      </AccountSection>
      <AccountSection title="Personal">
        <FieldSkeleton />
      </AccountSection>
    </SectionPanel>
  );
}

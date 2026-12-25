import { cn } from "@huglead/ui";
import { AccountSection } from "../../account/AccountSection";
import { SectionPanel } from "../../account/SectionPanel";
import { FieldSkeleton } from "../../forms/FieldSkeleton";

export function CompanyProfileSkeleton() {
  return (
    <SectionPanel>
      <AccountSection title="What you sell">
        <FieldSkeleton className={cn("h-49")} />
        <FieldSkeleton />
        <FieldSkeleton />
      </AccountSection>
      <AccountSection title="Company">
        <FieldSkeleton />
      </AccountSection>
      <AccountSection title="Social accounts">
        <FieldSkeleton />
      </AccountSection>
    </SectionPanel>
  );
}

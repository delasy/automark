import { cn } from "@huglead/ui";
import { LeadPanelSection } from "./LeadPanelSection";

const BAR = cn("skeleton h-3.5 rounded-chip");

export function LeadPanelSkeleton() {
  return (
    <div aria-hidden="true">
      <LeadPanelSection>
        <div className="flex flex-col gap-2.5">
          <span className={cn(BAR, "w-32")} />
          <span className={cn(BAR, "w-full")} />
          <span className={cn(BAR, "w-3/4")} />
        </div>
      </LeadPanelSection>
      <LeadPanelSection>
        <span className={cn(BAR, "block w-40")} />
        <span className="skeleton mt-3 block h-36 rounded-card" />
        <span className="skeleton mt-3 block h-9 w-24 rounded-control" />
      </LeadPanelSection>
    </div>
  );
}

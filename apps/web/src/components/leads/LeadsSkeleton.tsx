import { cn } from "@huglead/ui";
import {
  LEAD_ACTION_CLASS,
  LEAD_COMPANY_CLASS,
  LEAD_CONTACT_CLASS,
  LEAD_FOUND_CLASS,
  LEAD_PANEL_CLASS,
  LEAD_REASON_CLASS,
  LEAD_ROW_CLASS,
  LEAD_SCORE_CLASS,
} from "./lead-list-styles";
import { LeadListPanel } from "./LeadListPanel";

const ROW_COUNT = 6;
const BAR = cn("skeleton h-3.5 max-w-full rounded-chip");

export function LeadsSkeleton() {
  return (
    <div aria-hidden="true" className={LEAD_PANEL_CLASS}>
      <LeadListPanel>
        {Array.from({ length: ROW_COUNT }, (_, index) => (
          <li className={LEAD_ROW_CLASS} key={index}>
            <div className={cn(LEAD_CONTACT_CLASS, "gap-1.5")}>
              <span className={cn(BAR, "w-32")} />
              <span className={cn(BAR, "h-3 w-24")} />
            </div>
            <div className={cn(LEAD_COMPANY_CLASS, "max-md:mt-1.5")}>
              <span className={cn(BAR, "w-20")} />
            </div>
            <div className={cn(LEAD_REASON_CLASS, "gap-1.5")}>
              <span className={cn(BAR, "w-64")} />
              <span className={cn(BAR, "h-3 w-28")} />
            </div>
            <div className={LEAD_SCORE_CLASS}>
              <span className={cn(BAR, "inline-block w-6 align-middle")} />
            </div>
            <span className="skeleton h-5.5 w-15 rounded-chip" />
            <div className={LEAD_FOUND_CLASS}>
              <span className={cn(BAR, "inline-block w-12 align-middle")} />
            </div>
            <div className={LEAD_ACTION_CLASS}>
              <span className={cn(BAR, "w-14")} />
            </div>
          </li>
        ))}
      </LeadListPanel>
    </div>
  );
}

import { cn } from "@huglead/ui";
import {
  PLAN_CARD_BODY_CLASS,
  PLAN_CARD_CLASS,
  PLAN_CARD_FOOTER_CLASS,
  PLAN_CARD_HEAD_CLASS,
  PLAN_CARD_LINE_CLASS,
} from "./plan-card.constant";

const BAR = cn("skeleton rounded-chip");
const ACTION_WIDTHS = [cn("sm:w-51"), cn("sm:w-37.5")];

export function OrganizationPlanCardSkeleton() {
  return (
    <div aria-hidden="true" className={PLAN_CARD_CLASS}>
      <div className={PLAN_CARD_BODY_CLASS}>
        <div className={cn(PLAN_CARD_HEAD_CLASS, "h-6.5")}>
          <span className={cn(BAR, "h-5 w-34")} />
          <span className={cn(BAR, "h-5.5 w-13")} />
        </div>
        <div className={cn(PLAN_CARD_LINE_CLASS, "flex h-5 items-center sm:h-5.25")}>
          <span className={cn(BAR, "h-3.5 w-40")} />
        </div>
      </div>

      <div className={PLAN_CARD_FOOTER_CLASS}>
        {ACTION_WIDTHS.map((width) => (
          <span
            className={cn("skeleton h-9 rounded-control sm:h-8 sm:rounded-control-sm", width)}
            key={width}
          />
        ))}
      </div>
    </div>
  );
}

import { cn } from "@huglead/ui";
import {
  PLAN_BOX_ACTIONS_CLASS,
  PLAN_BOX_BODY_CLASS,
  PLAN_BOX_CLASS,
  PLAN_BOX_HEAD_CLASS,
  PLAN_BOX_META_CLASS,
  PLAN_BOX_PRICE_CLASS,
  PLAN_BOX_STRIP_CLASS,
} from "./plan-card-styles";

const BAR = cn("skeleton block rounded-chip");
const ACTION_WIDTHS = [cn("sm:w-27.5"), cn("sm:w-58.5")];
const STRIP_WIDTHS = [cn("sm:w-50.5"), cn("sm:w-37")];

export function CurrentPlanSummarySkeleton() {
  return (
    <div aria-hidden="true" className={PLAN_BOX_CLASS}>
      <div className={PLAN_BOX_BODY_CLASS}>
        <div className={PLAN_BOX_HEAD_CLASS}>
          <div className="flex h-6.5 items-center gap-2.5">
            <span className={cn(BAR, "h-5 w-16")} />
            <span className={cn(BAR, "h-5.5 w-14")} />
          </div>

          <div className={PLAN_BOX_PRICE_CLASS}>
            <span className="flex h-6.5 items-center">
              <span className={cn(BAR, "h-5 w-20")} />
            </span>
            <span className="flex h-5 items-center max-sm:hidden">
              <span className={cn(BAR, "h-3 w-24")} />
            </span>
          </div>

          <div className={cn("flex h-5 items-center", PLAN_BOX_META_CLASS)}>
            <span className={cn(BAR, "h-3 w-56")} />
          </div>
        </div>

        <span className="skeleton mt-3.5 block h-1.75 rounded-full sm:mt-4" />

        <div className={PLAN_BOX_ACTIONS_CLASS}>
          {ACTION_WIDTHS.map((width) => (
            <span className={cn("skeleton block h-9 rounded-control", width)} key={width} />
          ))}
        </div>
      </div>

      <div className={PLAN_BOX_STRIP_CLASS}>
        {STRIP_WIDTHS.map((width) => (
          <span
            className={cn("skeleton block h-9 rounded-control sm:h-8 sm:rounded-control-sm", width)}
            key={width}
          />
        ))}
      </div>
    </div>
  );
}

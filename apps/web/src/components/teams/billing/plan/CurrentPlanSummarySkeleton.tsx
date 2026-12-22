import { cn } from "@automark/ui";
import { PLAN_CARD_CLASS } from "./plan-card-styles";

const PLAN_ACTION_WIDTHS = [cn("w-24"), cn("w-44")];

export function CurrentPlanSummarySkeleton() {
  return (
    <div aria-hidden="true" className={PLAN_CARD_CLASS}>
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <div className="skeleton h-4 w-20 rounded" />
              <div className="skeleton h-5 w-12 rounded-chip" />
            </div>
            <div className="flex h-4 items-center">
              <div className="skeleton h-3 w-44 rounded" />
            </div>
          </div>

          <div className="flex flex-col items-end gap-0.5">
            <div className="flex h-8 items-center">
              <div className="skeleton h-7 w-24 rounded" />
            </div>
            <div className="flex h-4 items-center">
              <div className="skeleton h-3 w-20 rounded" />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          {PLAN_ACTION_WIDTHS.map((width) => (
            <div className={cn("skeleton h-8 rounded-md", width)} key={width} />
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 p-4">
        <div className="skeleton h-8 w-52 rounded-md" />
        <div className="skeleton h-8 w-36 rounded-md" />
      </div>
    </div>
  );
}

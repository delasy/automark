import { PLAN_CARD_CLASS } from "./plan-card.constant";

export function TeamPlanCardSkeleton() {
  return (
    <div aria-hidden="true" className={PLAN_CARD_CLASS}>
      <div className="flex h-7 items-center">
        <div className="skeleton h-5 w-72 max-w-full rounded-chip" />
      </div>
      <div className="skeleton h-9 w-44 rounded-control sm:h-8 sm:rounded-control-sm" />
    </div>
  );
}

import { selfServePlanKeys } from "@huglead/shared/constants";
import { getPlanCatalog } from "../../lib/plan-catalog";
import { findCatalogPrices, recommendedPlan } from "../../lib/plan-display.util";
import { PricingIntervalScope } from "./PricingIntervalScope";
import { PricingPlanCard } from "./PricingPlanCard";

export async function PricingPlansSection() {
  const plans = await getPlanCatalog();

  return (
    <PricingIntervalScope>
      <ul aria-label="Plans" className="grid gap-3 md:grid-cols-3 md:gap-4">
        {selfServePlanKeys.map((plan) => (
          <PricingPlanCard
            key={plan}
            plan={plan}
            prices={findCatalogPrices(plans, plan)}
            recommended={plan === recommendedPlan}
          />
        ))}
      </ul>
    </PricingIntervalScope>
  );
}

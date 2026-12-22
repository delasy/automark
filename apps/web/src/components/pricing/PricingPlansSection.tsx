import { selfServePlanKeys } from "@automark/shared/constants";
import { getPlanCatalog } from "../../lib/plan-catalog";
import { findCatalogPrices, recommendedPlan } from "../../lib/plan-display.util";
import { MarketingPageBlock } from "../marketing/MarketingPageBlock";
import { PricingIntervalScope } from "./PricingIntervalScope";
import { PricingPlanCard } from "./PricingPlanCard";

export async function PricingPlansSection() {
  const plans = await getPlanCatalog();

  return (
    <MarketingPageBlock as="div">
      <PricingIntervalScope>
        <ul aria-label="Plans" className="grid gap-4 md:grid-cols-3">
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
    </MarketingPageBlock>
  );
}

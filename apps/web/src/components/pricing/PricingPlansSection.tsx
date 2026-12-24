import { MarketingPageBlock } from "../marketing/MarketingPageBlock";
import { PricingPlanCard } from "./PricingPlanCard";

export function PricingPlansSection() {
  return (
    <MarketingPageBlock as="div">
      <PricingPlanCard />
    </MarketingPageBlock>
  );
}

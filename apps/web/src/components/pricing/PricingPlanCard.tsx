import type { SelfServeTeamPlanKey } from "@huglead/shared/constants";
import { planLabels } from "@huglead/shared/constants";
import type { PlanIntervalPricesDto } from "@huglead/shared/dtos";
import { cn, Text } from "@huglead/ui";
import { PRICING_RECOMMENDED_LABEL } from "../../content/marketing-copy";
import { marketingPlanCardClassName } from "../marketing/marketing-plan-card.constant";
import {
  marketingEyebrowClassName,
  marketingMetaClassName,
} from "../marketing/marketing-type.constant";
import { PlanCardBody } from "./PlanCardBody";

interface PricingPlanCardProps {
  plan: SelfServeTeamPlanKey;
  prices: PlanIntervalPricesDto;
  recommended: boolean;
}

export function PricingPlanCard({ plan, prices, recommended }: Readonly<PricingPlanCardProps>) {
  return (
    <li className={cn(marketingPlanCardClassName, recommended ? "inset-ring-border-strong" : "")}>
      <div className="flex min-h-5 items-center justify-between gap-2">
        <Text as="span" className={marketingEyebrowClassName}>
          {planLabels[plan]}
        </Text>

        {recommended ? (
          <Text as="span" className={cn(marketingMetaClassName, "text-fg")}>
            {PRICING_RECOMMENDED_LABEL}
          </Text>
        ) : null}
      </div>

      <PlanCardBody plan={plan} prices={prices} />
    </li>
  );
}

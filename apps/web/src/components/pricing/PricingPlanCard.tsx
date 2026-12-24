import type { SelfServeTeamPlanKey } from "@huglead/shared/constants";
import { planLabels } from "@huglead/shared/constants";
import type { PlanIntervalPricesDto } from "@huglead/shared/dtos";
import { Chip, cn, Text } from "@huglead/ui";
import { PRICING_RECOMMENDED_LABEL } from "../../content/marketing-copy";
import {
  marketingFeaturedPlanCardClassName,
  marketingPlanCardClassName,
} from "../marketing/marketing-plan-card.constant";
import { PlanCardBody } from "./PlanCardBody";

interface PricingPlanCardProps {
  plan: SelfServeTeamPlanKey;
  prices: PlanIntervalPricesDto;
  recommended: boolean;
}

export function PricingPlanCard({ plan, prices, recommended }: Readonly<PricingPlanCardProps>) {
  return (
    <li
      className={cn(recommended ? marketingFeaturedPlanCardClassName : marketingPlanCardClassName)}
    >
      <div className="flex h-6 items-center justify-between gap-2.5">
        <Text
          as="span"
          className={cn("text-lead/6 font-semibold", recommended ? "text-accent-fg" : "")}
        >
          {planLabels[plan]}
        </Text>

        {recommended ? <Chip color="inverse">{PRICING_RECOMMENDED_LABEL}</Chip> : null}
      </div>

      <PlanCardBody plan={plan} prices={prices} recommended={recommended} />
    </li>
  );
}

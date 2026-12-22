import type { BillingInterval, SelfServeTeamPlanKey } from "@automark/shared/constants";
import { billingIntervals, routes } from "@automark/shared/constants";
import type { PlanIntervalPricesDto, TeamPlanPriceDto } from "@automark/shared/dtos";
import { Button, cn, Heading, Text } from "@automark/ui";
import { SIGNUP_CTA_LABEL } from "../../content/marketing-copy";
import { analyticsCtaAttributes } from "../../lib/analytics-cta";
import {
  formatPlanMemberCap,
  formatPlanPrice,
  priceUnavailableLabel,
  resolveIntervalPrice,
} from "../../lib/plan-display.util";
import { marketingPhoneTargetClassName } from "../marketing/marketing-layout.constant";
import { marketingHeadingClassName } from "../marketing/marketing-type.constant";

const HEADLINE_PRICE_SUFFIXES: Readonly<Record<BillingInterval, string>> = {
  month: "/month",
  year: "/year",
};

interface PlanHeadlinePriceProps {
  interval: BillingInterval;
  price: TeamPlanPriceDto | null;
}

function PlanHeadlinePrice({ interval, price }: Readonly<PlanHeadlinePriceProps>) {
  return (
    <div
      className={cn(
        "mt-4 flex",
        interval === "year"
          ? "hidden group-data-[interval=year]/interval:flex"
          : "group-data-[interval=year]/interval:hidden",
      )}
    >
      <Heading className={marketingHeadingClassName(32)} level={3}>
        {price === null ? (
          priceUnavailableLabel
        ) : (
          <>
            {formatPlanPrice(null, price)}{" "}
            <span className="font-mono text-sm font-normal tracking-normal text-fg-muted">
              {HEADLINE_PRICE_SUFFIXES[interval]}
            </span>
          </>
        )}
      </Heading>
    </div>
  );
}

interface PlanCardBodyProps {
  plan: SelfServeTeamPlanKey;
  prices: PlanIntervalPricesDto;
}

export function PlanCardBody({ plan, prices }: Readonly<PlanCardBodyProps>) {
  return (
    <>
      {billingIntervals.map((interval) => (
        <PlanHeadlinePrice
          interval={interval}
          key={interval}
          price={resolveIntervalPrice(prices, interval)}
        />
      ))}

      <Text className="mt-4 text-sm text-fg">{formatPlanMemberCap(plan)}</Text>

      <div className="mt-auto pt-6">
        <Button
          className={cn("w-full", marketingPhoneTargetClassName)}
          cta
          href={routes.signup}
          {...analyticsCtaAttributes({ cta: "start_trial", location: "pricing_plan_card", plan })}
        >
          {SIGNUP_CTA_LABEL}
        </Button>
      </div>
    </>
  );
}

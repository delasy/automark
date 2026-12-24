import { UsersIcon } from "@heroicons/react/24/outline";
import type { BillingInterval, SelfServeTeamPlanKey } from "@huglead/shared/constants";
import { billingIntervals, routes } from "@huglead/shared/constants";
import type { PlanIntervalPricesDto, TeamPlanPriceDto } from "@huglead/shared/dtos";
import { Button, cn, Heading, Text } from "@huglead/ui";
import { SIGNUP_CTA_LABEL } from "../../content/marketing-copy";
import { analyticsCtaAttributes } from "../../lib/analytics-cta";
import {
  formatPlanMemberCap,
  formatPlanPrice,
  priceUnavailableLabel,
  resolveIntervalPrice,
} from "../../lib/plan-display.util";

const HEADLINE_PRICE_SUFFIXES: Readonly<Record<BillingInterval, string>> = {
  month: "/month",
  year: "/year",
};

interface PlanHeadlinePriceProps {
  interval: BillingInterval;
  price: TeamPlanPriceDto | null;
  recommended: boolean;
}

function PlanHeadlinePrice({ interval, price, recommended }: Readonly<PlanHeadlinePriceProps>) {
  return (
    <div
      className={cn(
        interval === "year"
          ? "hidden group-data-[interval=year]/interval:block"
          : "group-data-[interval=year]/interval:hidden",
      )}
    >
      <Heading
        className={cn(
          "flex items-baseline gap-1.5",
          price === null
            ? "text-xl/10.5 tracking-snug md:text-xl/13.75"
            : "text-heading-40 tracking-price md:text-heading-52 md:tracking-price",
          recommended ? "text-accent-fg" : "",
        )}
        level={3}
      >
        {price === null ? (
          priceUnavailableLabel
        ) : (
          <>
            {formatPlanPrice(null, price)}{" "}
            <span
              className={cn(
                "text-base/6 font-normal tracking-snug",
                recommended ? "text-accent-fg/92" : "text-fg-muted",
              )}
            >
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
  recommended: boolean;
}

export function PlanCardBody({ plan, prices, recommended }: Readonly<PlanCardBodyProps>) {
  return (
    <>
      <div
        className={cn(
          "mt-2.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1",
          "md:mt-5 md:flex-col md:flex-nowrap md:items-start md:gap-5",
        )}
      >
        {billingIntervals.map((interval) => (
          <PlanHeadlinePrice
            interval={interval}
            key={interval}
            price={resolveIntervalPrice(prices, interval)}
            recommended={recommended}
          />
        ))}

        <Text
          className={cn(
            "flex shrink-0 items-center gap-2.25 text-card/5.5 font-medium",
            recommended ? "text-accent-fg" : "",
          )}
        >
          <UsersIcon
            aria-hidden="true"
            className={cn(
              "size-4.75 shrink-0 max-md:hidden",
              recommended ? "text-accent-fg" : "text-accent",
            )}
          />
          {formatPlanMemberCap(plan)}
        </Text>
      </div>

      <div className="mt-auto pt-4 md:pt-7">
        <Button
          className="w-full"
          color="neutral"
          href={routes.signup}
          size="card"
          variant={recommended ? "inverse" : "outline"}
          {...analyticsCtaAttributes({ cta: "start_trial", location: "pricing_plan_card", plan })}
        >
          {SIGNUP_CTA_LABEL}
        </Button>
      </div>
    </>
  );
}

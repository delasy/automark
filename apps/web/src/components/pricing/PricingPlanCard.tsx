import { CheckIcon } from "@heroicons/react/24/outline";
import { hugleadPlan, routes } from "@huglead/shared/constants";
import { Button, cn, Heading, Link, Text } from "@huglead/ui";
import {
  PRICING_INCLUDED,
  PRICING_REFUND,
  PRICING_TERMS,
  SIGNUP_CTA_LABEL,
} from "../../content/marketing-copy";
import { PLAN_PRICE } from "../../content/plan-price";
import { analyticsCtaAttributes } from "../../lib/analytics-cta";
import { marketingPhoneTargetClassName } from "../marketing/marketing-layout.constant";
import { marketingPlanCardClassName } from "../marketing/marketing-plan-card.constant";
import {
  marketingHeadingClassName,
  marketingInlineLinkClassName,
} from "../marketing/marketing-type.constant";

export function PricingPlanCard() {
  return (
    <div className={cn(marketingPlanCardClassName, "w-full max-w-md gap-6 self-center")}>
      <Heading className={marketingHeadingClassName(36, 52)} level={2}>
        {PLAN_PRICE}{" "}
        <span className="text-lg font-normal tracking-normal text-fg-muted">
          / {hugleadPlan.INTERVAL}
        </span>
      </Heading>

      <ul className="flex flex-col gap-2.5">
        {PRICING_INCLUDED.map((line) => (
          <li className="flex items-start gap-2.5" key={line}>
            <CheckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
            <Text as="span" className="text-sm/5 text-fg">
              {line}
            </Text>
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-3">
        <Button
          className={cn("w-full", marketingPhoneTargetClassName)}
          href={routes.signup}
          {...analyticsCtaAttributes({ cta: "sign_up", location: "pricing_plan_card" })}
        >
          {SIGNUP_CTA_LABEL}
        </Button>

        <Text as="div" className="flex flex-col items-center gap-1 text-center text-fg-muted">
          <span className="text-balance">{PRICING_TERMS}</span>
          <Link
            className={cn(
              marketingInlineLinkClassName,
              "inline-flex items-center",
              marketingPhoneTargetClassName,
            )}
            href={routes.refunds}
          >
            {PRICING_REFUND}
          </Link>
        </Text>
      </div>
    </div>
  );
}

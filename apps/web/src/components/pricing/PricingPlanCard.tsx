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
import { BluePanel } from "../BluePanel";
import { VisitorSwitch } from "../layouts/VisitorSwitch";
import { marketingPhoneTargetClassName } from "../marketing/marketing-layout.constant";
import { marketingInverseLinkClassName } from "../marketing/marketing-type.constant";

const ctaClassName = cn("mt-7 w-full md:mt-8.5");

export function PricingPlanCard() {
  return (
    <div
      className={cn(
        "grid w-full max-w-215 self-center rounded-3xl bg-bg p-2.5 shadow-popover",
        "md:grid-cols-[minmax(0,1fr)_23.25rem]",
      )}
    >
      <BluePanel className="rounded-dialog px-4 pt-6 pb-4 md:order-last md:px-8 md:pt-8.5 md:pb-7">
        <Heading
          className={cn(
            "flex flex-wrap items-baseline gap-x-1.75 text-heading-66 tracking-price text-accent-fg",
            "tabular-nums md:text-heading-72",
          )}
          level={2}
        >
          {PLAN_PRICE}{" "}
          <span className="text-lead/5.75 font-normal tracking-snug whitespace-nowrap">
            / {hugleadPlan.INTERVAL}
          </span>
        </Heading>

        <VisitorSwitch
          signedIn={
            <Button className={ctaClassName} href={routes.dashboard} size="lg" variant="inverse">
              Open Huglead
            </Button>
          }
          signedOut={
            <Button
              className={ctaClassName}
              href={routes.signup}
              size="lg"
              variant="inverse"
              {...analyticsCtaAttributes({ cta: "sign_up", location: "pricing_plan_card" })}
            >
              {SIGNUP_CTA_LABEL}
            </Button>
          }
        />

        <Text className="mt-4 text-center text-balance text-accent-fg">{PRICING_TERMS}</Text>
        <Link
          className={cn(
            marketingInverseLinkClassName,
            "inline-flex items-center self-center text-center text-sm/5 underline md:mt-0.75",
            marketingPhoneTargetClassName,
          )}
          href={routes.refunds}
        >
          {PRICING_REFUND}
        </Link>
      </BluePanel>

      <ul className="flex flex-col justify-center gap-4 px-4 pt-6.5 pb-6 md:gap-4.5 md:p-8.5">
        {PRICING_INCLUDED.map((line) => (
          <li className="flex items-start gap-3.25" key={line}>
            <span
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-tint",
              )}
            >
              <CheckIcon aria-hidden="true" className="size-3.5 text-accent" />
            </span>
            <Text
              as="span"
              className="py-px text-lead-sm/5.5 font-medium tracking-snug text-pretty"
            >
              {line}
            </Text>
          </li>
        ))}
      </ul>
    </div>
  );
}

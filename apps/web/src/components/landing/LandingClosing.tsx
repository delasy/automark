import { routes } from "@huglead/shared/constants";
import { Button, cn, Heading, Link, Text } from "@huglead/ui";
import { LANDING_PRICE, SIGNUP_CTA_LABEL } from "../../content/marketing-copy";
import { PLAN_MONTHLY_PRICE } from "../../content/plan-price";
import { analyticsCtaAttributes } from "../../lib/analytics-cta";
import { BluePanel } from "../BluePanel";
import { marketingPhoneTargetClassName } from "../marketing/marketing-layout.constant";
import {
  marketingHeadingClassName,
  marketingInverseLinkClassName,
} from "../marketing/marketing-type.constant";

const HEADING_ID = "price-heading";

export function LandingClosing() {
  return (
    <BluePanel
      aria-labelledby={HEADING_ID}
      className="min-h-54 justify-end px-5.5 py-6 md:px-7.5 md:py-7"
      id="price"
    >
      <Heading
        className={cn(marketingHeadingClassName(36, 40), "text-accent-fg tabular-nums")}
        id={HEADING_ID}
        level={2}
      >
        {PLAN_MONTHLY_PRICE}
      </Heading>
      <Text className="mt-1.5 text-base/5.5 tracking-snug text-accent-fg">
        {LANDING_PRICE.terms}
      </Text>

      <div className="mt-6 flex items-center gap-4.5">
        <Button
          className="px-6"
          href={routes.signup}
          size="lg"
          variant="inverse"
          {...analyticsCtaAttributes({ cta: "sign_up", location: "landing_closing" })}
        >
          {SIGNUP_CTA_LABEL}
        </Button>
        <Link
          className={cn(
            marketingInverseLinkClassName,
            "inline-flex items-center text-card/5.5",
            marketingPhoneTargetClassName,
          )}
          href={routes.pricing}
        >
          {LANDING_PRICE.pricingLabel}
        </Link>
      </div>
    </BluePanel>
  );
}

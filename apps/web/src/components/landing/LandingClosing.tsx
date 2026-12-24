import { routes } from "@huglead/shared/constants";
import { Button, cn, Link, Text } from "@huglead/ui";
import { LANDING_PRICE, SIGNUP_CTA_LABEL } from "../../content/marketing-copy";
import { PLAN_MONTHLY_PRICE } from "../../content/plan-price";
import { analyticsCtaAttributes } from "../../lib/analytics-cta";
import { marketingPhoneTargetClassName } from "../marketing/marketing-layout.constant";
import { marketingInlineLinkClassName } from "../marketing/marketing-type.constant";
import { MarketingSplitBlock } from "../marketing/MarketingSplitBlock";

export function LandingClosing() {
  return (
    <MarketingSplitBlock id="price" name={PLAN_MONTHLY_PRICE}>
      <Text className="text-lg/7 text-fg-muted">{LANDING_PRICE.terms}</Text>

      <div className="flex items-center gap-5">
        <Button
          className={marketingPhoneTargetClassName}
          cta
          href={routes.signup}
          size="lg"
          {...analyticsCtaAttributes({ cta: "sign_up", location: "landing_closing" })}
        >
          {SIGNUP_CTA_LABEL}
        </Button>
        <Link
          className={cn(
            marketingInlineLinkClassName,
            "inline-flex items-center",
            marketingPhoneTargetClassName,
          )}
          href={routes.pricing}
        >
          {LANDING_PRICE.pricingLabel}
        </Link>
      </div>
    </MarketingSplitBlock>
  );
}

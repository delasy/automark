import { routes } from "@huglead/shared/constants";
import { Button, cn } from "@huglead/ui";
import { LANDING_COPY, SIGNUP_CTA_LABEL } from "../../content/marketing-copy";
import { analyticsCtaAttributes } from "../../lib/analytics-cta";
import { marketingPhoneTargetClassName } from "../marketing/marketing-layout.constant";
import { marketingHeadingClassName } from "../marketing/marketing-type.constant";
import { MarketingHeaderBand } from "../marketing/MarketingHeaderBand";
import { MarketingHeaderCopy } from "../marketing/MarketingHeaderCopy";

export function LandingHero() {
  return (
    <MarketingHeaderBand as="section">
      <MarketingHeaderCopy
        actions={
          <>
            <Button
              className={marketingPhoneTargetClassName}
              cta
              href={routes.signup}
              size="lg"
              {...analyticsCtaAttributes({ cta: "sign_up", location: "landing_hero" })}
            >
              {SIGNUP_CTA_LABEL}
            </Button>
            <Button
              className={marketingPhoneTargetClassName}
              color="neutral"
              cta
              href={routes.connect}
              size="lg"
              variant="outline"
            >
              {LANDING_COPY.connectLabel}
            </Button>
          </>
        }
        heading={LANDING_COPY.heading}
        headingClassName={cn(marketingHeadingClassName(40, 64), "max-w-4xl")}
        intro={LANDING_COPY.intro}
        introClassName="mt-6"
      />
    </MarketingHeaderBand>
  );
}

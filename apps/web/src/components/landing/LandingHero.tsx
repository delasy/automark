import { routes } from "@automark/shared/constants";
import { Button, cn, Heading, Text } from "@automark/ui";
import { LANDING_COPY, LOGIN_CTA_LABEL, SIGNUP_CTA_LABEL } from "../../content/marketing-copy";
import { analyticsCtaAttributes } from "../../lib/analytics-cta";
import {
  marketingContainerClassName,
  marketingPhoneTargetClassName,
} from "../marketing/marketing-layout.constant";
import { marketingHeadingClassName } from "../marketing/marketing-type.constant";

export function LandingHero() {
  return (
    <section className={cn(marketingContainerClassName, "py-24 md:py-32")}>
      <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
        <Heading className={cn(marketingHeadingClassName(40, 56), "text-balance")} level={1}>
          {LANDING_COPY.heading}
        </Heading>

        <Text className="mt-6 text-lg/7 text-pretty text-fg-muted">{LANDING_COPY.intro}</Text>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
          <Button
            className={marketingPhoneTargetClassName}
            cta
            href={routes.signup}
            size="lg"
            {...analyticsCtaAttributes({ cta: "start_trial", location: "landing_hero" })}
          >
            {SIGNUP_CTA_LABEL}
          </Button>
          <Button
            className={marketingPhoneTargetClassName}
            color="neutral"
            cta
            href={routes.login}
            size="lg"
            variant="outline"
          >
            {LOGIN_CTA_LABEL}
          </Button>
        </div>
      </div>
    </section>
  );
}

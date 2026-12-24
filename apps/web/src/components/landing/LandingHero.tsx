import { routes } from "@huglead/shared/constants";
import { Button, cn, Heading, Text } from "@huglead/ui";
import { LANDING_COPY, SIGNUP_CTA_LABEL } from "../../content/marketing-copy";
import { analyticsCtaAttributes } from "../../lib/analytics-cta";
import { marketingHeadingClassName } from "../marketing/marketing-type.constant";

export function LandingHero() {
  return (
    <section className="flex flex-col items-center pt-9 pb-9 md:pt-14.5 md:pb-14">
      <Heading
        className={cn(
          marketingHeadingClassName(36, 66),
          "max-w-225 text-center tracking-hero text-balance lg:text-wrap",
        )}
        level={1}
      >
        {LANDING_COPY.heading}
      </Heading>

      <Text
        className={cn(
          "mt-4 max-w-165 text-center text-lead-sm/6.25 tracking-snug text-pretty text-fg-soft",
          "md:mt-5 md:text-lg/6.75 lg:text-wrap",
        )}
      >
        {LANDING_COPY.intro}
      </Text>

      <div className="mt-6 flex w-full flex-wrap justify-center gap-2.5 md:mt-7">
        <Button
          className="max-sm:flex-1 sm:px-6"
          href={routes.signup}
          size="lg"
          {...analyticsCtaAttributes({ cta: "sign_up", location: "landing_hero" })}
        >
          {SIGNUP_CTA_LABEL}
        </Button>
        <Button
          className="max-sm:flex-1 sm:px-5.5"
          color="neutral"
          href={routes.connect}
          size="lg"
          variant="outline"
        >
          {LANDING_COPY.connectLabel}
        </Button>
      </div>
    </section>
  );
}

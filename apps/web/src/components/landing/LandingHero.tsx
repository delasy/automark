import { routes } from "@huglead/shared/constants";
import { Button, cn, Heading, Text } from "@huglead/ui";
import { LANDING_COPY, LOGIN_CTA_LABEL, SIGNUP_CTA_LABEL } from "../../content/marketing-copy";
import { analyticsCtaAttributes } from "../../lib/analytics-cta";
import { marketingHeadingClassName } from "../marketing/marketing-type.constant";
import { LandingPreview } from "./LandingPreview";

export function LandingHero() {
  return (
    <section
      className={cn(
        "flex flex-1 flex-col items-center overflow-clip px-5 pt-9 pb-14",
        "sm:px-6 md:pt-14.5 lg:pb-0",
      )}
    >
      <Heading
        className={cn(
          marketingHeadingClassName(36, 66),
          "max-w-190 text-center tracking-hero text-pretty",
        )}
        level={1}
      >
        {LANDING_COPY.heading}
      </Heading>

      <Text
        className={cn(
          "mt-4 max-w-150 text-center text-lead-sm/6.25 text-pretty text-fg-soft",
          "md:mt-5 md:text-lg/6.75",
        )}
      >
        {LANDING_COPY.intro}
      </Text>

      <div className="mt-6 flex w-full justify-center gap-2.5 md:mt-7">
        <Button
          className="max-sm:flex-1 sm:px-6"
          href={routes.signup}
          size="lg"
          {...analyticsCtaAttributes({ cta: "start_trial", location: "landing_hero" })}
        >
          {SIGNUP_CTA_LABEL}
        </Button>
        <Button
          className="max-sm:flex-1 sm:px-6"
          color="neutral"
          href={routes.login}
          size="lg"
          variant="outline"
        >
          {LOGIN_CTA_LABEL}
        </Button>
      </div>

      <LandingPreview />
    </section>
  );
}

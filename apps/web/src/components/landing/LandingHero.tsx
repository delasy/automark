import { routes } from "@huglead/shared/constants";
import { Button, cn, Heading, Text } from "@huglead/ui";
import { LANDING_COPY } from "../../content/marketing-copy";
import { analyticsCtaAttributes } from "../../lib/analytics-cta";
import { brandDescription, brandHeadline } from "../../lib/brand";
import { ConnectMenu } from "./ConnectMenu";
import { LandingHeroBackdrop } from "./LandingHeroBackdrop";
import { LandingHeroLead } from "./LandingHeroLead";

export function LandingHero() {
  return (
    <section className="relative isolate z-1 flex min-h-242 flex-col sm:min-h-225">
      <LandingHeroBackdrop />

      <div
        className={cn(
          "relative z-1 flex grow flex-col items-center px-5 pt-23 pb-12 text-center lg:pt-26",
        )}
      >
        <Text
          as="span"
          className={cn(
            "flex h-8 shrink-0 items-center rounded-full bg-white/50 px-3.5 text-label/5 font-medium",
            "text-landing-fg-badge inset-ring inset-ring-white/55",
          )}
        >
          {LANDING_COPY.badge}
        </Text>

        <Heading
          className={cn(
            "mt-4.5 max-w-240 font-landing-light text-landing-hero font-light",
            "tracking-landing-hero text-pretty min-[26rem]:max-xl:text-balance sm:mt-5.5",
          )}
          level={1}
        >
          {brandHeadline}
        </Heading>

        <Text
          className={cn(
            "mt-4 max-w-165 text-lead/6.25 tracking-landing-copy text-pretty text-landing-fg-sky",
            "sm:mt-5 sm:text-lg/6.75 sm:max-md:text-balance",
          )}
        >
          {brandDescription}
        </Text>

        <div className="mt-6 flex w-full flex-col gap-3 sm:mt-7 sm:w-auto sm:flex-row">
          <Button
            href={routes.signup}
            size="marketing"
            variant="marketing"
            {...analyticsCtaAttributes({ cta: "sign_up", location: "landing_hero" })}
          >
            {LANDING_COPY.signupLabel}
          </Button>
          <ConnectMenu />
        </div>
      </div>

      <LandingHeroLead />
    </section>
  );
}

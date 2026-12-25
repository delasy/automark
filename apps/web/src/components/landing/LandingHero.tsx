import { cn, ContextDevLogo, Heading, Link, Text } from "@huglead/ui";
import { LANDING_COPY } from "../../content/marketing-copy";
import { brandHeadline } from "../../lib/brand";
import { ConnectMenu } from "./ConnectMenu";
import { LandingHeroBackdrop } from "./LandingHeroBackdrop";
import { LandingHeroDescription } from "./LandingHeroDescription";
import { LandingSignupButton } from "./LandingSignupButton";

const CONTEXT_DEV_URL = "https://context.dev";

export function LandingHero() {
  return (
    <section className="relative isolate z-1 flex min-h-218 flex-col sm:min-h-215">
      <LandingHeroBackdrop />

      <div
        className={cn(
          "relative z-1 flex grow flex-col items-center px-5 pt-23 pb-12 text-center lg:pt-31",
        )}
      >
        <Link
          className={cn(
            "flex h-9 shrink-0 items-center gap-2 rounded-full bg-white/50 px-4 text-label/5 font-medium",
            "text-landing-fg-badge inset-ring inset-ring-white/55",
            "transition-colors duration-200 ease-quick hover:bg-white hover:text-accent hover:no-underline",
            "focus-visible:bg-white focus-visible:text-accent focus-visible:outline-2",
            "focus-visible:outline-offset-2 focus-visible:outline-accent",
          )}
          href={CONTEXT_DEV_URL}
          rel="noopener"
          target="_blank"
        >
          {LANDING_COPY.poweredByLabel} <ContextDevLogo className="h-4 w-auto shrink-0" />
          {LANDING_COPY.poweredByName}
        </Link>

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
            "mt-4 max-w-180 text-lead/6.25 tracking-landing-copy text-balance text-landing-fg-sky",
            "sm:mt-5 sm:text-lg/6.75",
          )}
        >
          <LandingHeroDescription />
        </Text>

        <div className="mt-6 flex w-full flex-col gap-3 sm:mt-7 sm:w-auto sm:flex-row">
          <LandingSignupButton location="landing_hero" />
          <ConnectMenu />
        </div>
      </div>
    </section>
  );
}

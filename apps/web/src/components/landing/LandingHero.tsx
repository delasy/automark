import { cn, ContextDevLogo, Heading, Link, Text } from "@huglead/ui";
import { LANDING_COPY, LANDING_FREE_LEADS_NOTE, LANDING_HERO } from "../../content/marketing-copy";
import { brandHeadline } from "../../lib/brand";
import { ConnectMenu } from "./ConnectMenu";
import { LandingHeroBackdrop } from "./LandingHeroBackdrop";
import { LandingHeroLead } from "./LandingHeroLead";
import { LandingSignupButton } from "./LandingSignupButton";

const CONTEXT_DEV_URL = "https://context.dev";

export function LandingHero() {
  return (
    <section
      className={cn(
        "relative isolate z-1 flex flex-col items-center px-5 pt-22 pb-14 text-center sm:px-6",
        "sm:pt-23 lg:pt-28 lg:pb-16",
      )}
    >
      <LandingHeroBackdrop />

      <Heading
        className={cn(
          "max-w-300 font-landing-light text-landing-hero font-light",
          "tracking-landing-hero text-balance",
        )}
        level={1}
      >
        {brandHeadline}
      </Heading>

      <Text
        className={cn(
          "mt-4 max-w-172 text-base/6 tracking-snug text-balance text-landing-fg-sky",
          "sm:text-lg/6.75 sm:tracking-landing-copy",
        )}
      >
        {LANDING_HERO.description}
      </Text>

      <div className="mt-6 flex w-full flex-col gap-3 sm:w-auto sm:flex-row lg:mt-7">
        <LandingSignupButton label={LANDING_COPY.findLeadsLabel} location="landing_hero" />
        <ConnectMenu className="max-sm:hidden" />
      </div>

      <Text className="mt-3.5 text-sm/5 text-balance text-landing-fg-sky">
        {LANDING_FREE_LEADS_NOTE}
      </Text>

      <LandingHeroLead className="mt-5.5 landing-tile:mt-9" />

      <Link
        className={cn(
          "mt-7 flex h-9 shrink-0 items-center gap-2 rounded-full bg-white/50 px-4 text-label/5",
          "font-medium text-landing-fg-badge inset-ring inset-ring-white/55",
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
    </section>
  );
}

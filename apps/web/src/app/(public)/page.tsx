import { routes } from "@huglead/shared/constants";
import { cn } from "@huglead/ui";
import type { Metadata } from "next";
import { LandingClosing } from "../../components/landing/LandingClosing";
import { LandingControl } from "../../components/landing/LandingControl";
import { LandingExampleLead } from "../../components/landing/LandingExampleLead";
import { LandingHero } from "../../components/landing/LandingHero";
import { LandingShell } from "../../components/landing/LandingShell";
import { LandingSteps } from "../../components/landing/LandingSteps";
import { marketingContainerClassName } from "../../components/marketing/marketing-layout.constant";
import { loadStarCount } from "../../lib/github-stars";
import { canonicalPageMetadata } from "../../lib/site-url";

export const metadata: Metadata = {
  ...canonicalPageMetadata(routes.home),
};

export default async function HomePage() {
  return (
    <LandingShell starCount={await loadStarCount()}>
      <LandingHero />

      <div className="bg-linear-to-b from-landing-fog from-55% to-landing-mist">
        <div className={cn(marketingContainerClassName, "py-14 md:py-28")}>
          <div className="mx-auto max-w-250">
            <LandingExampleLead />
            <LandingSteps />
            <div className="mt-3.5 grid gap-3.5 md:grid-cols-2">
              <LandingControl />
              <LandingClosing />
            </div>
          </div>
        </div>
      </div>
    </LandingShell>
  );
}

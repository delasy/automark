import { routes } from "@huglead/shared/constants";
import { cn } from "@huglead/ui";
import type { Metadata } from "next";
import { LandingClosing } from "../../components/landing/LandingClosing";
import { LandingControl } from "../../components/landing/LandingControl";
import { LandingHero } from "../../components/landing/LandingHero";
import { LandingOutreach } from "../../components/landing/LandingOutreach";
import { LandingScoring } from "../../components/landing/LandingScoring";
import { LandingSetup } from "../../components/landing/LandingSetup";
import { LandingShell } from "../../components/landing/LandingShell";
import { LandingSignals } from "../../components/landing/LandingSignals";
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

      <LandingSignals />
      <LandingScoring />
      <LandingOutreach />
      <LandingSetup />

      <div className="bg-landing-dawn">
        <div className={cn(marketingContainerClassName, "py-14 md:py-28")}>
          <div className="mx-auto grid max-w-250 gap-3.5 md:grid-cols-2">
            <LandingControl />
            <LandingClosing />
          </div>
        </div>
      </div>
    </LandingShell>
  );
}

import { routes } from "@huglead/shared/constants";
import type { Metadata } from "next";
import { LandingClosing } from "../../components/landing/LandingClosing";
import { LandingCompare } from "../../components/landing/LandingCompare";
import { LandingFaq } from "../../components/landing/LandingFaq";
import { LandingFirstLeads } from "../../components/landing/LandingFirstLeads";
import { LandingHero } from "../../components/landing/LandingHero";
import { LandingOutreach } from "../../components/landing/LandingOutreach";
import { LandingPricing } from "../../components/landing/LandingPricing";
import { LandingScoring } from "../../components/landing/LandingScoring";
import { LandingShell } from "../../components/landing/LandingShell";
import { loadStarCount, shownStarCount } from "../../lib/github-stars";
import { canonicalPageMetadata } from "../../lib/site-url";

export const metadata: Metadata = {
  ...canonicalPageMetadata(routes.home),
};

export default async function HomePage() {
  return (
    <LandingShell starCount={shownStarCount(await loadStarCount())}>
      <LandingHero />
      <LandingCompare />
      <LandingFirstLeads />
      <LandingScoring />
      <LandingOutreach />
      <LandingPricing />
      <LandingFaq />
      <LandingClosing />
    </LandingShell>
  );
}

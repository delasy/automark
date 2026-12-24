import { routes } from "@huglead/shared/constants";
import type { Metadata } from "next";
import { LandingClosing } from "../../components/landing/LandingClosing";
import { LandingControl } from "../../components/landing/LandingControl";
import { LandingExampleLead } from "../../components/landing/LandingExampleLead";
import { LandingHero } from "../../components/landing/LandingHero";
import { LandingSteps } from "../../components/landing/LandingSteps";
import { MinimalPageShell } from "../../components/layouts/MinimalPageShell";
import { canonicalPageMetadata } from "../../lib/site-url";

export const metadata: Metadata = {
  ...canonicalPageMetadata(routes.home),
};

export default function HomePage() {
  return (
    <MinimalPageShell className="max-w-250 pb-14 md:pb-18" currentPath={routes.home}>
      <LandingHero />
      <LandingExampleLead />
      <LandingSteps />
      <div className="mt-3.5 grid gap-3.5 md:grid-cols-2">
        <LandingControl />
        <LandingClosing />
      </div>
    </MinimalPageShell>
  );
}

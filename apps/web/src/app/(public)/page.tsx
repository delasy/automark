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
    <MinimalPageShell currentPath={routes.home} maxWidthClass="max-w-5xl">
      <LandingHero />
      <LandingSteps />
      <LandingExampleLead />
      <LandingControl />
      <LandingClosing />
    </MinimalPageShell>
  );
}

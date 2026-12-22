import { routes } from "@automark/shared/constants";
import type { Metadata } from "next";
import { LandingHero } from "../../components/landing/LandingHero";
import { SITE_MAIN_ID } from "../../components/layouts/site-nav.constant";
import { SiteFooter } from "../../components/layouts/SiteFooter";
import { SiteHeader } from "../../components/layouts/SiteHeader";
import { canonicalPageMetadata } from "../../lib/site-url";

export const metadata: Metadata = {
  ...canonicalPageMetadata(routes.home),
};

export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-fg">
      <SiteHeader currentPath={routes.home} />

      <main className="w-full flex-1 outline-none" id={SITE_MAIN_ID} tabIndex={-1}>
        <LandingHero />
      </main>

      <SiteFooter />
    </div>
  );
}

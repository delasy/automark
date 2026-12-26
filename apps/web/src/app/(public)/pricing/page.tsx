import { routes } from "@huglead/shared/constants";
import type { Metadata } from "next";
import { MinimalPageShell } from "../../../components/layouts/MinimalPageShell";
import {
  SiteHeaderVisitorButtons,
  SiteHeaderVisitorMenuLogin,
} from "../../../components/layouts/SiteHeaderVisitorActions";
import { PricingHeader } from "../../../components/pricing/PricingHeader";
import { PricingPlanCard } from "../../../components/pricing/PricingPlanCard";
import { PRICING_COPY } from "../../../content/marketing-copy";
import { canonicalPageMetadata } from "../../../lib/site-url";

export const metadata: Metadata = {
  title: PRICING_COPY.title,
  description: PRICING_COPY.description,
  ...canonicalPageMetadata(routes.pricing),
};

export default function PricingPage() {
  return (
    <MinimalPageShell
      className="max-w-270 pt-6 pb-14 md:pt-16 md:pb-18"
      currentPath={routes.pricing}
      headerActions={<SiteHeaderVisitorButtons />}
      headerMenuActions={<SiteHeaderVisitorMenuLogin />}
    >
      <PricingHeader />
      <div className="mt-8 flex flex-col md:mt-11">
        <PricingPlanCard />
      </div>
    </MinimalPageShell>
  );
}

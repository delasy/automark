import { routes } from "@automark/shared/constants";
import type { Metadata } from "next";
import { MinimalPageShell } from "../../../components/layouts/MinimalPageShell";
import { PricingHeader } from "../../../components/pricing/PricingHeader";
import { PricingPlansSection } from "../../../components/pricing/PricingPlansSection";
import { PRICING_COPY } from "../../../content/marketing-copy";
import { canonicalPageMetadata } from "../../../lib/site-url";

export const metadata: Metadata = {
  title: PRICING_COPY.title,
  description: PRICING_COPY.description,
  ...canonicalPageMetadata(routes.pricing),
};

export default function PricingPage() {
  return (
    <MinimalPageShell currentPath={routes.pricing} maxWidthClass="max-w-5xl">
      <PricingHeader />
      <PricingPlansSection />
    </MinimalPageShell>
  );
}

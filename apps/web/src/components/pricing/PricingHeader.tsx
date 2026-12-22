import { PRICING_COPY, PRICING_EYEBROW } from "../../content/marketing-copy";
import { MarketingPageHeader } from "../marketing/MarketingPageHeader";

export function PricingHeader() {
  return <MarketingPageHeader as="section" copy={PRICING_COPY} eyebrow={PRICING_EYEBROW} />;
}

import type { ReactNode } from "react";
import type { MarketingPageCopy } from "../../content/marketing-copy";
import { type MarketingHeaderBandElement, MarketingHeaderBand } from "./MarketingHeaderBand";
import { MarketingHeaderCopy } from "./MarketingHeaderCopy";

interface MarketingPageHeaderProps {
  actions?: ReactNode;
  as?: MarketingHeaderBandElement;
  copy: MarketingPageCopy;
  eyebrow?: string;
  introClassName?: string;
}

export function MarketingPageHeader({
  actions,
  as,
  copy,
  eyebrow,
  introClassName,
}: Readonly<MarketingPageHeaderProps>) {
  return (
    <MarketingHeaderBand as={as}>
      <MarketingHeaderCopy
        actions={actions}
        eyebrow={eyebrow}
        heading={copy.heading}
        intro={copy.intro}
        introClassName={introClassName}
      />
    </MarketingHeaderBand>
  );
}

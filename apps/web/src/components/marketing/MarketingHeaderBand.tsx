import type { ReactNode } from "react";

export type MarketingHeaderBandElement = "div" | "header" | "section";

interface MarketingHeaderBandProps {
  as?: MarketingHeaderBandElement;
  children: ReactNode;
}

export function MarketingHeaderBand({
  as: Tag = "div",
  children,
}: Readonly<MarketingHeaderBandProps>) {
  return <Tag className="relative py-10 md:py-12">{children}</Tag>;
}

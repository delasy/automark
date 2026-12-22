import type { ReactNode } from "react";

interface MarketingPageBlockProps {
  as?: "div" | "section";
  children: ReactNode;
  id?: string;
  labelledBy?: string;
}

export function MarketingPageBlock({
  as: Tag = "section",
  children,
  id,
  labelledBy,
}: Readonly<MarketingPageBlockProps>) {
  return (
    <Tag aria-labelledby={labelledBy} className="relative py-12 md:py-16" id={id}>
      {children}
    </Tag>
  );
}

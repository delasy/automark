import { resolveLinkRel } from "@automark/shared/utils";
import type { ComponentPropsWithoutRef } from "react";
import { marketingInlineLinkClassName } from "./marketing-type.constant";

interface MarketingProseAnchorProps extends ComponentPropsWithoutRef<"a"> {
  node?: unknown;
}

export function MarketingProseAnchor({
  children,
  href,
  node: _node,
  ...props
}: Readonly<MarketingProseAnchorProps>) {
  return (
    <a
      className={marketingInlineLinkClassName}
      href={href}
      {...props}
      rel={href === undefined ? undefined : resolveLinkRel(href)}
    >
      {children}
    </a>
  );
}

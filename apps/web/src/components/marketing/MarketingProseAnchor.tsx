import { resolveLinkRel } from "@huglead/shared/utils";
import { Link } from "@huglead/ui";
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
  if (href === undefined) {
    return <a {...props}>{children}</a>;
  }

  return (
    <Link
      className={marketingInlineLinkClassName}
      href={href}
      {...props}
      rel={resolveLinkRel(href)}
    >
      {children}
    </Link>
  );
}

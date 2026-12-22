import type { MouseEventHandler } from "react";
import { HoverPrefetchLink } from "../HoverPrefetchLink";
import type { SiteNavLink } from "./site-nav.constant";

interface SiteNavLinkItemProps {
  className: string;
  currentPath: string | undefined;
  link: SiteNavLink;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
}

export function SiteNavLinkItem({
  className,
  currentPath,
  link,
  onClick,
}: Readonly<SiteNavLinkItemProps>) {
  return (
    <li>
      <HoverPrefetchLink
        aria-current={link.href === currentPath ? "page" : undefined}
        className={className}
        href={link.href}
        onClick={onClick}
      >
        {link.label}
      </HoverPrefetchLink>
    </li>
  );
}

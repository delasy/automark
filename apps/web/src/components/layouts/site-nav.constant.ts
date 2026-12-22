import { routes } from "@automark/shared/constants";
import { cn } from "@automark/ui";

export interface SiteNavLink {
  href: string;
  label: string;
}

export const SITE_PRIMARY_LINKS: ReadonlyArray<SiteNavLink> = [
  { href: routes.pricing, label: "Pricing" },
  { href: routes.changelog, label: "Changelog" },
];

export const SITE_MAIN_ID = "main";

export const siteLinkFocusClassName = cn(
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
);

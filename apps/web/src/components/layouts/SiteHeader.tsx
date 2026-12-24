import { routes } from "@huglead/shared/constants";
import { cn, Link } from "@huglead/ui";
import type { ReactNode } from "react";
import { LogoLockup } from "../LogoLockup";
import {
  marketingContainerClassName,
  marketingPhoneTargetClassName,
} from "../marketing/marketing-layout.constant";
import { SITE_MAIN_ID, SITE_PRIMARY_LINKS, siteLinkFocusClassName } from "./site-nav.constant";
import { SiteHeaderAuthButtons } from "./SiteHeaderAuthButtons";
import { SiteNavLinkItem } from "./SiteNavLinkItem";

interface SiteHeaderProps {
  actions?: ReactNode;
  currentPath?: string;
}

export function SiteHeader({
  actions = <SiteHeaderAuthButtons />,
  currentPath,
}: Readonly<SiteHeaderProps>) {
  return (
    <>
      <a
        className={cn(
          "sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50",
          "focus:rounded-md focus:bg-bg focus:px-3 focus:py-2 focus:text-sm/5 focus:font-medium",
          "focus:text-fg focus:inset-ring focus:inset-ring-border-strong",
          siteLinkFocusClassName,
        )}
        href={`#${SITE_MAIN_ID}`}
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-40 h-site-header border-b border-border bg-bg/90 backdrop-blur">
        <nav
          aria-label="Primary"
          className={cn(marketingContainerClassName, "flex h-full items-center gap-1 sm:gap-2")}
        >
          <Link
            aria-label="Huglead home"
            className={cn(
              "flex shrink-0 items-center rounded-md sm:mr-6",
              marketingPhoneTargetClassName,
              siteLinkFocusClassName,
            )}
            href={routes.home}
          >
            <LogoLockup wordmarkClassName="hidden sm:inline" />
          </Link>

          <ul className="flex items-center gap-1">
            {SITE_PRIMARY_LINKS.map((link) => (
              <SiteNavLinkItem
                className={cn(
                  "inline-flex items-center rounded-md px-2.5 py-1.5 text-sm/5 text-fg-muted",
                  "transition-colors duration-150 ease-quick hover:bg-bg-hover hover:text-fg",
                  "aria-[current=page]:text-fg",
                  marketingPhoneTargetClassName,
                  siteLinkFocusClassName,
                  link.footerOnPhone === true ? "max-sm:hidden" : "",
                )}
                currentPath={currentPath}
                key={link.href}
                link={link}
              />
            ))}
          </ul>

          <div className="ml-auto flex items-center gap-1 sm:gap-2">{actions}</div>
        </nav>
      </header>
    </>
  );
}

import { routes } from "@huglead/shared/constants";
import { cn, Link } from "@huglead/ui";
import type { ReactNode } from "react";
import { LogoLockup } from "../LogoLockup";
import { marketingContainerClassName } from "../marketing/marketing-layout.constant";
import { SITE_PRIMARY_LINKS, siteLinkFocusClassName } from "./site-nav.constant";
import { SiteHeaderAuthButtons } from "./SiteHeaderAuthButtons";
import { SiteHeaderBar } from "./SiteHeaderBar";
import { SiteHeaderMenu } from "./SiteHeaderMenu";
import { SiteHeaderMenuLogin } from "./SiteHeaderMenuLogin";
import { SiteNavLinkItem } from "./SiteNavLinkItem";
import { SkipToContent } from "./SkipToContent";

interface SiteHeaderProps {
  actions?: ReactNode;
  currentPath?: string;
  menuActions?: ReactNode;
}

export function SiteHeader({
  actions = <SiteHeaderAuthButtons />,
  currentPath,
  menuActions = <SiteHeaderMenuLogin />,
}: Readonly<SiteHeaderProps>) {
  return (
    <>
      <SkipToContent />

      <SiteHeaderBar>
        <nav
          aria-label="Primary"
          className={cn(marketingContainerClassName, "flex h-full items-center max-sm:pr-2.5")}
        >
          <Link
            aria-label="Huglead home"
            className={cn("mr-7 flex shrink-0 items-center rounded-chip", siteLinkFocusClassName)}
            href={routes.home}
          >
            <LogoLockup />
          </Link>

          <ul className="flex items-center gap-0.5 max-sm:hidden">
            {SITE_PRIMARY_LINKS.map((link) => (
              <SiteNavLinkItem
                className={cn(
                  "inline-flex h-8.5 items-center rounded-control-sm px-3 text-row font-medium",
                  "text-sidebar-ink transition-colors duration-150 ease-quick",
                  "hover:bg-white/40 hover:text-fg hover:no-underline",
                  "aria-[current=page]:bg-white/60 aria-[current=page]:text-fg",
                  siteLinkFocusClassName,
                )}
                currentPath={currentPath}
                key={link.href}
                link={link}
              />
            ))}
          </ul>

          <div className="ml-auto flex items-center gap-1.5">
            {actions}
            <SiteHeaderMenu>{menuActions}</SiteHeaderMenu>
          </div>
        </nav>
      </SiteHeaderBar>
    </>
  );
}

import { routes } from "@huglead/shared/constants";
import { cn, Link } from "@huglead/ui";
import type { ReactNode } from "react";
import { LogoLockup } from "../LogoLockup";
import { JumpNav } from "../marketing/JumpNav";
import { marketingContainerClassName } from "../marketing/marketing-layout.constant";
import { SITE_MAIN_ID, SITE_PRIMARY_LINKS, siteLinkFocusClassName } from "./site-nav.constant";
import { SiteHeaderAuthButtons } from "./SiteHeaderAuthButtons";
import { SiteHeaderBar } from "./SiteHeaderBar";
import { SiteHeaderMenu } from "./SiteHeaderMenu";
import { SiteHeaderMenuLogin } from "./SiteHeaderMenuLogin";
import { SiteNavLinkItem } from "./SiteNavLinkItem";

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
      <JumpNav aria-label="Skip links">
        <Link
          className={cn(
            "sr-only hover:no-underline focus:not-sr-only focus:fixed focus:top-3 focus:left-3",
            "focus:z-50 focus:rounded-control focus:bg-bg focus:px-3.5 focus:py-2 focus:text-sm/5",
            "focus:font-medium focus:text-fg focus:shadow-control",
            siteLinkFocusClassName,
          )}
          href={`#${SITE_MAIN_ID}`}
        >
          Skip to content
        </Link>
      </JumpNav>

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

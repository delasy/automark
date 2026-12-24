import { routes } from "@huglead/shared/constants";
import { cn, Link, Peaks } from "@huglead/ui";
import type { ReactNode } from "react";
import { LogoLockup } from "../LogoLockup";
import { siteLinkFocusClassName } from "./site-nav.constant";

interface CardPageFrameProps {
  children: ReactNode;
  className?: string;
}

export function CardPageFrame({ children, className }: Readonly<CardPageFrameProps>) {
  return (
    <main className="relative flex min-h-dvh shrink-0 flex-col overflow-x-clip">
      <Peaks className="absolute bottom-0 left-1/2 w-full min-w-360 -translate-x-1/2 max-sm:hidden" />

      <div className="relative flex h-16 shrink-0 items-center px-4 sm:h-20 sm:px-8">
        <Link
          aria-label="Huglead home"
          className={cn("flex items-center rounded-chip", siteLinkFocusClassName)}
          href={routes.home}
        >
          <LogoLockup />
        </Link>
      </div>

      <div
        className={cn(
          "relative flex flex-1 flex-col items-center px-4 pt-4",
          "pb-[calc(1.5rem+var(--consent-height,0px))]",
          "sm:justify-center sm:px-6 sm:pt-0 sm:pb-[calc(5rem+var(--consent-height,0px))] lg:pb-20",
        )}
      >
        <div
          className={cn(
            "w-full max-w-106 rounded-auth-phone bg-bg px-5.5 pt-6.5 pb-7 shadow-panel",
            "sm:rounded-auth sm:px-8 sm:pt-7.5 sm:pb-8 sm:shadow-popover",
            className,
          )}
        >
          {children}
        </div>
      </div>
    </main>
  );
}

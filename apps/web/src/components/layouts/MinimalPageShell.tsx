import { cn } from "@huglead/ui";
import type { ReactNode } from "react";
import { marketingContainerClassName } from "../marketing/marketing-layout.constant";
import { SITE_MAIN_ID } from "./site-nav.constant";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

interface MinimalPageShellProps {
  children: ReactNode;
  currentPath?: string;
  headerActions?: ReactNode;
  maxWidthClass: string;
}

export function MinimalPageShell({
  children,
  currentPath,
  headerActions,
  maxWidthClass,
}: Readonly<MinimalPageShellProps>) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-fg">
      <SiteHeader actions={headerActions} currentPath={currentPath} />

      <main className="w-full flex-1 py-16 outline-none" id={SITE_MAIN_ID} tabIndex={-1}>
        <div className={marketingContainerClassName}>
          <div className={cn("w-full", maxWidthClass)}>{children}</div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}

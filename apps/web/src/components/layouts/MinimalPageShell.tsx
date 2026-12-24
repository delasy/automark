import { cn } from "@huglead/ui";
import type { ReactNode } from "react";
import { marketingContainerClassName } from "../marketing/marketing-layout.constant";
import { SITE_MAIN_ID } from "./site-nav.constant";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

interface MinimalPageShellProps {
  children: ReactNode;
  className?: string;
  currentPath?: string;
  headerActions?: ReactNode;
  headerMenuActions?: ReactNode;
}

export function MinimalPageShell({
  children,
  className,
  currentPath,
  headerActions,
  headerMenuActions,
}: Readonly<MinimalPageShellProps>) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader
        actions={headerActions}
        currentPath={currentPath}
        menuActions={headerMenuActions}
      />

      <main className="flex w-full flex-1 flex-col outline-none" id={SITE_MAIN_ID} tabIndex={-1}>
        <div className={cn(marketingContainerClassName, "flex flex-1 flex-col")}>
          <div className={cn("mx-auto flex w-full flex-1 flex-col", className)}>{children}</div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}

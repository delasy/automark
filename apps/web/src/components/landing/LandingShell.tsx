import { cn } from "@huglead/ui";
import type { ReactNode } from "react";
import { SITE_MAIN_ID } from "../layouts/site-nav.constant";
import { SkipToContent } from "../layouts/SkipToContent";
import { geistLight } from "./landing-font";
import { LandingFooter } from "./LandingFooter";
import { LandingHeader } from "./LandingHeader";
import { LandingStarButton } from "./LandingStarButton";

interface LandingShellProps {
  children: ReactNode;
  starCount: number | null;
}

/** The landing page's own frame. Its sections paint their backgrounds, so `body`'s sky never shows. */
export function LandingShell({ children, starCount }: Readonly<LandingShellProps>) {
  return (
    <div
      className={cn(geistLight.variable, "flex min-h-dvh flex-col bg-landing-mist tracking-normal")}
    >
      <SkipToContent />
      <LandingHeader stars={<LandingStarButton starCount={starCount} />} />

      <main className="flex w-full flex-1 flex-col outline-none" id={SITE_MAIN_ID} tabIndex={-1}>
        {children}
      </main>

      <LandingFooter />
    </div>
  );
}

"use client";

import { cn } from "@huglead/ui";
import { usePathname } from "next/navigation";
import { isCappedPage } from "../../lib/capped-page";
import { LogoTile } from "../LogoTile";
import { CAPPED_PAGE_CLASS } from "../shell/app-page.constant";

const BAR = cn("skeleton rounded-chip");
const NAV_ROW_WIDTHS = [cn("w-10"), cn("w-15"), cn("w-16"), cn("w-11")];

export function AppBootSkeleton() {
  const capped = isCappedPage(usePathname());

  return (
    <div className="flex min-h-dvh shrink-0">
      <aside
        aria-hidden="true"
        className="hidden h-dvh w-58 shrink-0 flex-col py-3.5 pr-2 pl-3.5 lg:flex lg:in-data-sidebar-collapsed:hidden"
      >
        <div className="flex h-11 shrink-0 items-center gap-2.5 px-2">
          <LogoTile />
          <span className={cn(BAR, "h-3.5 w-28")} />
        </div>

        <div className="mt-3.5 flex min-h-0 flex-1 flex-col gap-0.5">
          {NAV_ROW_WIDTHS.map((width, index) => (
            <span className="flex h-9 shrink-0 items-center gap-2.5 px-2.5" key={index}>
              <span className={cn(BAR, "size-4.5")} />
              <span className={cn(BAR, "h-3.5", width)} />
            </span>
          ))}
        </div>

        <div className="mt-auto flex h-13.25 shrink-0 items-center gap-2 px-2">
          <span className="skeleton size-8 rounded-full" />
          <span className="flex flex-col gap-1.5">
            <span className={cn(BAR, "h-3 w-24")} />
            <span className={cn(BAR, "h-2.5 w-32")} />
          </span>
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <div
          aria-hidden="true"
          className={cn(
            "flex flex-col px-4 pb-6 lg:pt-4.5 lg:pr-7 lg:pb-7 lg:pl-5",
            "lg:in-data-sidebar-collapsed:pl-7",
            capped ? CAPPED_PAGE_CLASS : null,
          )}
        >
          <div className="flex h-16 shrink-0 items-center gap-3.5 lg:mb-4.5 lg:h-9">
            <span className={cn(BAR, "size-4.5")} />
            <span className={cn(BAR, "h-6 w-32")} />
          </div>

          <div className="mt-1 h-60 rounded-panel bg-bg shadow-panel lg:mt-0" />
        </div>
      </main>
    </div>
  );
}

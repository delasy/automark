"use client";

import { cn } from "@huglead/ui";
import { usePathname } from "next/navigation";
import { Fragment } from "react";
import { isCappedPage } from "../../lib/capped-page";
import { isSettingsPath } from "../../lib/settings-sections";
import { CAPPED_PAGE_CLASS } from "../shell/app-page.constant";

const BAR = cn("skeleton rounded-chip");
const NAV_ROW_WIDTHS = [cn("w-10"), cn("w-15"), cn("w-14")];
const SETTINGS_GROUPS = [
  { label: cn("w-20"), rows: [cn("w-13"), cn("w-16"), cn("w-11")] },
  { label: cn("w-22"), rows: [cn("w-27"), cn("w-10")] },
];

interface NavRowSkeletonProps {
  width: string;
}

function NavRowSkeleton({ width }: Readonly<NavRowSkeletonProps>) {
  return (
    <span className="flex h-9 shrink-0 items-center gap-2.5 px-2.5">
      <span className={cn(BAR, "size-4.5")} />
      <span className={cn(BAR, "h-3.5", width)} />
    </span>
  );
}

function SettingsNavSkeleton() {
  return (
    <>
      <NavRowSkeleton width={cn("w-9")} />
      {SETTINGS_GROUPS.map(({ label, rows }) => (
        <Fragment key={label}>
          <span className="mt-3 flex h-5.75 shrink-0 items-start px-2.5 pt-1">
            <span className={cn(BAR, "h-3", label)} />
          </span>
          {rows.map((width) => (
            <NavRowSkeleton key={width} width={width} />
          ))}
        </Fragment>
      ))}
    </>
  );
}

export function AppBootSkeleton() {
  const pathname = usePathname();
  const [, organizationSlug = ""] = pathname.split("/");
  const capped = isCappedPage(pathname);

  return (
    <div className="flex min-h-dvh shrink-0">
      <aside
        aria-hidden="true"
        className="hidden h-dvh w-58 shrink-0 flex-col py-3.5 pr-2 pl-3.5 lg:flex lg:in-data-sidebar-collapsed:hidden"
      >
        <div className="flex h-11 shrink-0 items-center gap-2.5 px-2">
          <span className="skeleton size-7 shrink-0 rounded-[28%]" />
          <span className={cn(BAR, "h-3.5 w-28")} />
        </div>

        <div className="mt-3.5 flex min-h-0 flex-1 flex-col gap-0.5">
          {isSettingsPath(pathname, organizationSlug) ? (
            <SettingsNavSkeleton />
          ) : (
            NAV_ROW_WIDTHS.map((width) => <NavRowSkeleton key={width} width={width} />)
          )}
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

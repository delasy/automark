"use client";

import { ActionHint, ButtonIcon, cn, Heading, SidebarIcon } from "@huglead/ui";
import type { ReactNode } from "react";
import { OrganizationAccessBanner } from "../organizations/OrganizationAccessBanner";
import { CAPPED_PAGE_CLASS } from "./app-page.constant";
import { useAppFrame } from "./AppFrameContext";
import { APP_SIDEBAR_ID } from "./AppSidebar";

interface AppPageProps {
  action?: ReactNode;
  capped?: boolean;
  children: ReactNode;
  title: string;
  titleInfo?: ReactNode;
}

export function AppPage({
  action,
  capped = false,
  children,
  title,
  titleInfo,
}: Readonly<AppPageProps>) {
  const { attachTrigger, collapsed, expanded, toggle, toggleShortcut } = useAppFrame();

  return (
    <div
      className={cn(
        "flex flex-col px-4 pb-6 lg:pt-4.5 lg:pr-7 lg:pb-7",
        "lg:transition-[padding] lg:duration-240 lg:ease-travel",
        collapsed ? "lg:pl-7" : "lg:pl-5",
        capped ? CAPPED_PAGE_CLASS : null,
      )}
    >
      <header className="-ml-2 flex h-16 shrink-0 items-center gap-1.5 lg:mb-4.5 lg:h-9 lg:gap-2">
        <ActionHint className="shrink-0" hint="Toggle sidebar" shortcut={toggleShortcut}>
          <ButtonIcon
            aria-controls={APP_SIDEBAR_ID}
            aria-expanded={expanded}
            aria-label="Toggle sidebar"
            className="size-10 lg:size-9"
            onClick={toggle}
            ref={attachTrigger}
            size="md"
            variant="sky"
          >
            <SidebarIcon />
          </ButtonIcon>
        </ActionHint>

        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <Heading className="min-w-0 truncate text-title lg:text-page" level={1}>
            {title}
          </Heading>
          {titleInfo}
        </div>

        {action}
      </header>

      <div className="flex flex-col gap-3.5 pt-1 lg:pt-0">
        <OrganizationAccessBanner />
        <div className="flex flex-col">{children}</div>
      </div>
    </div>
  );
}

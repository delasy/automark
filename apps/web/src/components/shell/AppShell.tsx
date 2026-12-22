"use client";

import type { ChangelogCard } from "@automark/shared/changelog";
import { ActionHint, ButtonIcon, cn } from "@automark/ui";
import { Bars3Icon } from "@heroicons/react/24/outline";
import { useRef, type ReactNode } from "react";
import { useOverlayDialog } from "../../hooks/useOverlayDialog";
import { useSidebarCollapsed } from "../../hooks/useSidebarCollapsed";
import { useActiveTeam } from "../../providers/ActiveTeamProvider";
import { ReactivateTeamBanner } from "../teams/ReactivateTeamBanner";
import { APP_SIDEBAR_ID, AppSidebar } from "./AppSidebar";

interface AppShellProps {
  children: ReactNode;
  updateCards: ReadonlyArray<ChangelogCard>;
}

export function AppShell({ children, updateCards }: Readonly<AppShellProps>) {
  const { closeMobile, collapsed, expanded, mobileOpen, toggle, toggleShortcut } =
    useSidebarCollapsed();
  const activeTeam = useActiveTeam();
  const panelRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useOverlayDialog({ onClose: closeMobile, open: mobileOpen, panelRef, triggerRef });

  return (
    <div className="flex h-full overflow-hidden bg-bg-elevated">
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-40 bg-black/50 motion-safe:animate-backdrop-in lg:hidden"
          onClick={closeMobile}
          role="presentation"
        />
      ) : null}

      <AppSidebar
        activeTeam={activeTeam}
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onNavigate={closeMobile}
        ref={panelRef}
        updateCards={updateCards}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        <div
          className={cn(
            "relative m-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-card bg-bg",
            "lg:transition-[margin] lg:duration-240 lg:ease-travel",
            collapsed ? "lg:ml-2" : "lg:ml-0",
            "overlay-ring after:inset-ring-border",
          )}
        >
          <header className="flex h-12 flex-shrink-0 items-center gap-2 border-b border-border px-2.5">
            <ActionHint className="shrink-0" hint="Toggle sidebar" shortcut={toggleShortcut}>
              <ButtonIcon
                aria-controls={APP_SIDEBAR_ID}
                aria-expanded={expanded}
                aria-label="Toggle sidebar"
                className="size-11 flex-shrink-0 lg:size-7"
                onClick={toggle}
                ref={triggerRef}
              >
                <Bars3Icon className="size-4" />
              </ButtonIcon>
            </ActionHint>
          </header>

          <ReactivateTeamBanner />

          <section className="relative min-h-0 flex-1 overflow-y-auto p-6 lg:p-8">
            {children}
          </section>
        </div>
      </main>
    </div>
  );
}

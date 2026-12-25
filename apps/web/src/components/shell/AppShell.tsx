"use client";

import type { ChangelogCard } from "@huglead/shared/changelog";
import { useMemo, useRef, type ReactNode } from "react";
import { useOverlayDialog } from "../../hooks/useOverlayDialog";
import { useRememberOrganizationPage } from "../../hooks/useRememberOrganizationPage";
import { useSidebarCollapsed } from "../../hooks/useSidebarCollapsed";
import { useActiveOrganization } from "../../providers/ActiveOrganizationProvider";
import { UnsavedChangesGuard } from "../UnsavedChangesGuard";
import { AppFrameContext, type AppFrame } from "./AppFrameContext";
import { AppSidebar } from "./AppSidebar";
import { useSidebarTrigger } from "./useSidebarTrigger";

interface AppShellProps {
  children: ReactNode;
  updateCards: ReadonlyArray<ChangelogCard>;
}

export function AppShell({ children, updateCards }: Readonly<AppShellProps>) {
  const { closeMobile, collapsed, expanded, mobileOpen, toggle, toggleShortcut } =
    useSidebarCollapsed();
  const activeOrganization = useActiveOrganization();
  const panelRef = useRef<HTMLElement>(null);
  const { attachTrigger, triggerRef } = useSidebarTrigger();

  useRememberOrganizationPage(activeOrganization);
  useOverlayDialog({ onClose: closeMobile, open: mobileOpen, panelRef, triggerRef });

  const frame = useMemo<AppFrame>(
    () => ({ attachTrigger, collapsed, expanded, toggle, toggleShortcut }),
    [attachTrigger, collapsed, expanded, toggle, toggleShortcut],
  );

  return (
    <AppFrameContext value={frame}>
      <div className="flex min-h-dvh shrink-0">
        {mobileOpen ? (
          <div
            className="fixed inset-0 z-40 bg-backdrop motion-safe:animate-backdrop-in lg:hidden"
            onClick={closeMobile}
            role="presentation"
          />
        ) : null}

        <AppSidebar
          activeOrganization={activeOrganization}
          collapsed={collapsed}
          mobileOpen={mobileOpen}
          onNavigate={closeMobile}
          ref={panelRef}
          updateCards={updateCards}
        />

        <main className="min-w-0 flex-1">{children}</main>
      </div>
      <UnsavedChangesGuard />
    </AppFrameContext>
  );
}

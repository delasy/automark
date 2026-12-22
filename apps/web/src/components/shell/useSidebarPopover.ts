"use client";

import { useCallback, useState } from "react";
import type { SidebarView } from "./sidebar-view";

type SidebarPopover = "account" | "team" | null;

interface SidebarPopoverState {
  accountOpen: boolean;
  handleAccountOpenChange: (open: boolean) => void;
  handleNavigate: () => void;
  handleTeamOpenChange: (open: boolean) => void;
  teamOpen: boolean;
}

export function useSidebarPopover(
  view: SidebarView,
  mobileOpen: boolean,
  onNavigate: () => void,
): SidebarPopoverState {
  const [openPopover, setOpenPopover] = useState<SidebarPopover>(null);
  const [overlayWasOpen, setOverlayWasOpen] = useState(mobileOpen);
  const [popoverView, setPopoverView] = useState(view);

  if (overlayWasOpen !== mobileOpen) {
    setOverlayWasOpen(mobileOpen);
    setOpenPopover(null);
  }

  if (popoverView !== view) {
    setPopoverView(view);
    setOpenPopover(null);
  }

  const handleTeamOpenChange = useCallback(
    (open: boolean) => setOpenPopover(open ? "team" : null),
    [],
  );

  const handleAccountOpenChange = useCallback(
    (open: boolean) => setOpenPopover(open ? "account" : null),
    [],
  );

  const handleNavigate = useCallback(() => {
    setOpenPopover(null);
    onNavigate();
  }, [onNavigate]);

  return {
    accountOpen: openPopover === "account",
    handleAccountOpenChange,
    handleNavigate,
    handleTeamOpenChange,
    teamOpen: openPopover === "team",
  };
}

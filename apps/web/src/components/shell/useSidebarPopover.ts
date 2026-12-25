"use client";

import { useCallback, useState } from "react";

type SidebarPopover = "account" | "organization" | null;

interface SidebarPopoverState {
  accountOpen: boolean;
  handleAccountOpenChange: (open: boolean) => void;
  handleNavigate: () => void;
  handleOrganizationOpenChange: (open: boolean) => void;
  organizationOpen: boolean;
}

export function useSidebarPopover(
  mobileOpen: boolean,
  onNavigate: () => void,
): SidebarPopoverState {
  const [openPopover, setOpenPopover] = useState<SidebarPopover>(null);
  const [overlayWasOpen, setOverlayWasOpen] = useState(mobileOpen);

  if (overlayWasOpen !== mobileOpen) {
    setOverlayWasOpen(mobileOpen);
    setOpenPopover(null);
  }

  const handleOrganizationOpenChange = useCallback(
    (open: boolean) => setOpenPopover(open ? "organization" : null),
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
    handleOrganizationOpenChange,
    organizationOpen: openPopover === "organization",
  };
}

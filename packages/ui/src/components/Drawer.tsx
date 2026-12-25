"use client";

import type { ReactNode } from "react";
import type { ExitMotion } from "../hooks/useExitMotion.js";
import { EASE_QUICK } from "../motion.js";
import { DialogOverlay } from "./DialogOverlay.js";

interface DrawerProps {
  children: ReactNode;
  labelledBy?: string;
  onClose: () => void;
}

const DRAWER_EXIT: ExitMotion = {
  easing: EASE_QUICK,
  panel: [{ transform: "translateX(calc(100% + 1rem))" }],
  panelMs: 180,
};

export function Drawer({ children, labelledBy, onClose }: Readonly<DrawerProps>) {
  return (
    <DialogOverlay
      className="justify-end overflow-clip sm:p-3"
      exit={DRAWER_EXIT}
      labelledBy={labelledBy}
      onClose={onClose}
      panelClassName="h-full animate-drawer-in sm:max-w-130 sm:rounded-dialog"
    >
      {children}
    </DialogOverlay>
  );
}

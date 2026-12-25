"use client";

import { type ReactNode, useRef } from "react";
import { createPortal } from "react-dom";
import { useDismissableOverlay } from "../hooks/useDismissableOverlay.js";
import { type ExitMotion, useExitMotion } from "../hooks/useExitMotion.js";
import { cn } from "../utils.js";
import { ExitBackdrop } from "./ExitBackdrop.js";
import { usePresence } from "./Presence.js";
import { useUiScope } from "./UiScope.js";

interface DialogOverlayProps {
  children: ReactNode;
  className: string;
  exit: ExitMotion;
  labelledBy?: string;
  onClose: () => void;
  panelClassName: string;
}

export function DialogOverlay({
  children,
  className,
  exit,
  labelledBy,
  onClose,
  panelClassName,
}: Readonly<DialogOverlayProps>) {
  const { exiting } = usePresence();
  const { isTopmost, panelRef, superseded } = useDismissableOverlay<HTMLDivElement>(onClose);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const { portalContainer } = useUiScope();

  useExitMotion(panelRef, backdropRef, exit);

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <>
      <ExitBackdrop isTopmost={isTopmost} ref={backdropRef} superseded={superseded} />
      <div
        aria-hidden={exiting ? true : undefined}
        className={cn(
          "fixed inset-0 z-100 flex animate-backdrop-in",
          className,
          isTopmost && !exiting ? "bg-backdrop" : "",
        )}
        data-overlay-exiting={exiting ? "" : undefined}
        inert={exiting}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            onClose();
          }
        }}
        role="presentation"
      >
        <div
          aria-label={labelledBy === undefined ? "Dialog" : undefined}
          aria-labelledby={labelledBy}
          aria-modal="true"
          className={cn(
            "flex w-full flex-col overflow-clip bg-bg-dialog shadow-modal outline-none",
            panelClassName,
            portalContainer === null ? null : "max-h-full",
          )}
          ref={panelRef}
          role="dialog"
          tabIndex={-1}
        >
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
        </div>
      </div>
    </>,
    portalContainer ?? document.body,
  );
}

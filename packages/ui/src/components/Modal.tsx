"use client";

import { XMarkIcon } from "@heroicons/react/24/outline";
import { type ReactNode, useRef } from "react";
import { createPortal } from "react-dom";
import { useDismissableOverlay } from "../hooks/useDismissableOverlay.js";
import { type ExitMotion, useExitMotion } from "../hooks/useExitMotion.js";
import { EASE_QUICK } from "../motion.js";
import { cn } from "../utils.js";
import { ButtonIcon } from "./ButtonIcon.js";
import { ExitBackdrop } from "./ExitBackdrop.js";
import { usePresence } from "./Presence.js";
import { useUiScope } from "./UiScope.js";

interface ModalProps {
  children: ReactNode;
  height?: string;
  labelledBy?: string;
  onClose: () => void;
  width?: string;
}

const MODAL_EXIT: ExitMotion = {
  easing: EASE_QUICK,
  panel: [{ opacity: 0, transform: "translateY(4px) scale(0.98)" }],
  panelMs: 150,
};

export function Modal({
  children,
  height,
  labelledBy,
  onClose,
  width = "max-w-3xl",
}: Readonly<ModalProps>) {
  const { exiting } = usePresence();
  const { isTopmost, panelRef, superseded } = useDismissableOverlay<HTMLDivElement>(onClose);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const { portalContainer } = useUiScope();

  useExitMotion(panelRef, backdropRef, MODAL_EXIT);

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <>
      <ExitBackdrop isTopmost={isTopmost} ref={backdropRef} superseded={superseded} />
      <div
        aria-hidden={exiting ? true : undefined}
        className={cn(
          "fixed inset-0 z-100 flex animate-backdrop-in items-center justify-center p-4 sm:p-6",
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
            "flex max-h-[90dvh] w-full animate-modal-in flex-col overflow-clip rounded-dialog",
            "bg-bg-dialog shadow-modal outline-none",
            height,
            width,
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

interface CloseButtonProps {
  className?: string;
  disabled?: boolean;
  onClick: () => void;
}

export function CloseButton({ className, disabled = false, onClick }: Readonly<CloseButtonProps>) {
  return (
    <ButtonIcon aria-label="Close" className={className} disabled={disabled} onClick={onClick}>
      <XMarkIcon aria-hidden="true" className="size-4" />
    </ButtonIcon>
  );
}

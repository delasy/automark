"use client";

import { EllipsisHorizontalIcon } from "@heroicons/react/24/outline";
import { ButtonIcon, cn, MenuPanel, prefersReducedMotion, useDismissable } from "@huglead/ui";
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ListHintTrigger, type ListHintHandle } from "./ListHint";

export type ChooseRowAction = (action?: () => void) => () => void;

interface RowActionsMenuProps {
  actionHint: ListHintHandle;
  busy?: boolean;
  children: (choose: ChooseRowAction) => ReactNode;
  name: string;
}

const ENTER_KEYFRAMES = "popover-in";

function revealPanel(panel: HTMLElement | null): void {
  panel?.scrollIntoView({
    behavior: prefersReducedMotion() ? "auto" : "smooth",
    block: "nearest",
  });
}

export function RowActionsMenu({
  actionHint,
  busy = false,
  children,
  name,
}: Readonly<RowActionsMenuProps>) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);

  useDismissable(open, close, panelRef);

  useLayoutEffect(() => {
    if (open && prefersReducedMotion()) {
      revealPanel(panelRef.current);
    }
  }, [open]);

  const choose: ChooseRowAction = (action) => () => {
    // The chosen item is about to go, so a dialog it opens could not give focus back to it.
    triggerRef.current?.focus({ preventScroll: true });
    setOpen(false);
    action?.();
  };

  const toggle = () => {
    if (!busy) {
      setOpen((prev) => !prev);
    }
  };

  return (
    <div className="relative shrink-0">
      <ListHintTrigger handle={actionHint} hint={open ? null : "Actions"}>
        <ButtonIcon
          active={open}
          aria-expanded={open}
          aria-label={`Actions for ${name}`}
          onClick={toggle}
          ref={triggerRef}
          size="base"
          softDisabled={busy}
        >
          <EllipsisHorizontalIcon className="size-4" />
        </ButtonIcon>
      </ListHintTrigger>

      <MenuPanel
        className={cn(
          "top-full right-0 mt-1 w-max min-w-46 origin-top-right scroll-mb-4",
          "after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-4",
        )}
        onAnimationEnd={(event) => {
          if (event.animationName === ENTER_KEYFRAMES) {
            revealPanel(event.currentTarget);
          }
        }}
        open={open}
        ref={panelRef}
      >
        {children(choose)}
      </MenuPanel>
    </div>
  );
}

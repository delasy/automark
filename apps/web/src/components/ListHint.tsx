"use client";

import { cn } from "@automark/ui";
import { Tooltip } from "@base-ui/react/tooltip";
import { useState, type ReactNode } from "react";
import { hasTruncatedText } from "../hooks/useTruncatedText";
import { HINT_POPUP_CLASS } from "./hint-popup";

export type ListHintHandle = Tooltip.Handle<string>;

interface ListHintProps {
  handle: ListHintHandle;
  whenTruncated?: boolean;
}

interface ListHintTriggerProps {
  children: ReactNode;
  className?: string;
  handle: ListHintHandle;
  hint: string | null;
  showWhenFits?: boolean;
}

function createListHint(): ListHintHandle {
  return Tooltip.createHandle<string>();
}

function hintAddsNothing(details: Tooltip.Root.ChangeEventDetails): boolean {
  const trigger = details.trigger ?? null;

  if (trigger?.hasAttribute("data-hint-when-fits") === true) {
    return false;
  }

  const row = trigger?.parentElement ?? null;
  return row === null || !hasTruncatedText(row);
}

export function useListHint(): ListHintHandle {
  const [handle] = useState(createListHint);
  return handle;
}

export function ListHint({ handle, whenTruncated = false }: Readonly<ListHintProps>) {
  const openOnlyWhenTruncated = (open: boolean, details: Tooltip.Root.ChangeEventDetails) => {
    if (!open || !hintAddsNothing(details)) {
      return;
    }

    details.cancel();

    if (handle.isOpen) {
      handle.close();
    }
  };

  return (
    <Tooltip.Root handle={handle} onOpenChange={whenTruncated ? openOnlyWhenTruncated : undefined}>
      {({ payload }) => (
        <Tooltip.Portal>
          <Tooltip.Positioner className="z-300" collisionPadding={8} side="top" sideOffset={8}>
            <Tooltip.Popup className={HINT_POPUP_CLASS} role="tooltip">
              {payload}
            </Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      )}
    </Tooltip.Root>
  );
}

export function ListHintTrigger({
  children,
  className,
  handle,
  hint,
  showWhenFits = false,
}: Readonly<ListHintTriggerProps>) {
  return (
    <Tooltip.Trigger
      disabled={hint === null}
      handle={handle}
      payload={hint ?? undefined}
      render={
        <span
          className={cn(
            "inline-flex *:disabled:pointer-events-none has-disabled:cursor-not-allowed",
            className,
          )}
          data-hint-when-fits={showWhenFits ? "" : undefined}
        />
      }
    >
      {children}
    </Tooltip.Trigger>
  );
}

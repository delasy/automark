"use client";

import { Tooltip, type TooltipPositionerProps } from "@base-ui/react/tooltip";
import type { ReactNode } from "react";
import { cn } from "../utils.js";

const DEFAULT_SIDE_OFFSET = 8;

interface ActionHintProps {
  align?: TooltipPositionerProps["align"];
  children: ReactNode;
  className?: string;
  focusable?: boolean;
  hint: string | null | undefined;
  shortcut?: string;
  sideOffset?: number;
}

export function ActionHint({
  align,
  children,
  className,
  focusable = false,
  hint,
  shortcut,
  sideOffset = DEFAULT_SIDE_OFFSET,
}: Readonly<ActionHintProps>) {
  const text = hint ?? null;
  const tabStop = focusable && text !== null;

  return (
    <Tooltip.Root disabled={text === null}>
      <Tooltip.Trigger
        render={
          <span
            className={cn(
              "inline-flex *:disabled:pointer-events-none has-disabled:cursor-not-allowed",
              tabStop
                ? cn(
                    "rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2",
                    "focus-visible:outline-accent",
                  )
                : "",
              className,
            )}
            tabIndex={tabStop ? 0 : undefined}
          />
        }
      >
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner
          align={align}
          className="z-300"
          collisionPadding={8}
          side="top"
          sideOffset={sideOffset}
        >
          <Tooltip.Popup
            className={cn(
              "max-w-80 rounded-control-sm bg-fg px-2.5 py-1.5 text-chip/4.5 text-bg",
              "transition-[opacity,translate] duration-140 ease-quick",
              "data-ending-style:opacity-0 data-starting-style:opacity-0",
              "data-[side=top]:data-starting-style:translate-y-0.5",
              "data-[side=bottom]:data-starting-style:-translate-y-0.5",
              shortcut === undefined ? "" : "flex items-center gap-2",
            )}
            role="tooltip"
          >
            {text}
            {shortcut === undefined ? null : (
              <kbd
                className={cn(
                  "inline-grid h-4.5 min-w-4.5 place-items-center rounded-sm bg-bg/22 px-1",
                  "font-sans text-kbd/none font-medium",
                )}
              >
                {shortcut}
              </kbd>
            )}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

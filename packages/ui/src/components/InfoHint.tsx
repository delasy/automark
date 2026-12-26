"use client";

import { Popover } from "@base-ui/react/popover";
import { InformationCircleIcon } from "@heroicons/react/24/outline";
import type { ReactNode } from "react";
import { cn, touchTarget } from "../utils.js";

type InfoHintTone = "attention" | "default";

export interface InfoHintProps {
  about: string;
  children: ReactNode;
  tone?: InfoHintTone;
}

const SIDE_OFFSET = 6;
const COLLISION_PADDING = 12;

const toneStyles: Record<InfoHintTone, string> = {
  attention: cn("bg-warning-tint text-warning-ink"),
  default: cn(
    "text-fg-soft hover:bg-bg-hover hover:text-fg",
    "data-popup-open:bg-bg-hover data-popup-open:text-fg",
  ),
};

// A span, not a button: a fieldset that is off for members would switch a native button off too.
export function InfoHint({ about, children, tone = "default" }: Readonly<InfoHintProps>) {
  const name = `About ${about}`;

  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label={tone === "attention" ? `${name}, needs attention` : name}
        className={cn(
          "inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-chip",
          "transition-colors duration-150 ease-quick",
          "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
          touchTarget,
          toneStyles[tone],
        )}
        nativeButton={false}
        openOnHover
        render={<span />}
      >
        <InformationCircleIcon className="size-4" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          align="start"
          className="z-300"
          collisionPadding={COLLISION_PADDING}
          sideOffset={SIDE_OFFSET}
        >
          <Popover.Popup
            aria-label={name}
            className={cn(
              "flex max-h-(--available-height) w-max max-w-[min(20rem,var(--available-width))]",
              "flex-col gap-2 overflow-y-auto rounded-menu bg-bg-popover p-3.5 shadow-popover",
              "text-dense/4.5 font-normal wrap-break-word text-fg-soft outline-none",
              "[&_code]:rounded-sm [&_code]:bg-bg-chip [&_code]:px-1 [&_code]:py-0.5",
              "[&_code]:font-mono [&_code]:text-fg [&_strong]:font-medium [&_strong]:text-fg",
              "[&_ul]:flex [&_ul]:flex-col [&_ul]:gap-1",
              "origin-(--transform-origin) transition-[opacity,scale] duration-140 ease-quick",
              "motion-reduce:transition-none",
              "data-starting-style:scale-97 data-starting-style:opacity-0",
              "data-ending-style:scale-98 data-ending-style:opacity-0",
            )}
          >
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

"use client";

import { ButtonIcon, cn } from "@automark/ui";
import { Popover } from "@base-ui/react/popover";
import { InformationCircleIcon } from "@heroicons/react/24/outline";

interface InfoPopoverProps {
  children: string;
  topic: string;
}

export function InfoPopover({ children, topic }: Readonly<InfoPopoverProps>) {
  return (
    <Popover.Root>
      <Popover.Trigger
        render={
          <ButtonIcon aria-label={`About ${topic}`} className="-my-1" size="sm">
            <InformationCircleIcon aria-hidden="true" className="size-4" />
          </ButtonIcon>
        }
      />

      <Popover.Portal>
        <Popover.Positioner className="z-200" collisionPadding={8} sideOffset={6}>
          <Popover.Popup
            className={cn(
              "max-w-xs rounded-card bg-bg-popover px-3 py-2 shadow-popover",
              "text-sm text-fg outline-none",
              "transition-opacity duration-150 motion-reduce:transition-none",
              "data-ending-style:opacity-0 data-starting-style:opacity-0",
            )}
          >
            <Popover.Description className="m-0">{children}</Popover.Description>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

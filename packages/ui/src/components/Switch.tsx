"use client";

import { Switch as BaseSwitch } from "@base-ui/react/switch";
import { type ComponentProps, useRef, useState } from "react";
import { cn, touchTarget } from "../utils.js";

export interface SwitchProps extends Omit<
  ComponentProps<typeof BaseSwitch.Root>,
  "children" | "className" | "nativeButton" | "render"
> {
  className?: string;
}

type RootProps = ComponentProps<typeof BaseSwitch.Root>;

const TRAVEL = 15;
const DRAG_SLOP = 3;
const RUBBER = 0.55;
const FLICK_VELOCITY = 0.11;
const VELOCITY_WINDOW_MS = 100;
const SWALLOW_MS = 400;

interface DragSample {
  t: number;
  x: number;
}

interface Drag {
  dragging: boolean;
  from: number;
  pointerId: number;
  samples: DragSample[];
  startX: number;
}

function rubberBand(overshoot: number): number {
  return (overshoot * TRAVEL * RUBBER) / (TRAVEL + RUBBER * Math.abs(overshoot));
}

function thumbOffset(raw: number): number {
  if (raw < 0) {
    return rubberBand(raw);
  }

  if (raw > TRAVEL) {
    return TRAVEL + rubberBand(raw - TRAVEL);
  }

  return raw;
}

function velocityOf(samples: ReadonlyArray<DragSample>): number {
  const last = samples.at(-1);
  const first = samples.find(
    (sample) => last !== undefined && last.t - sample.t <= VELOCITY_WINDOW_MS,
  );

  if (last === undefined || first === undefined || last.t === first.t) {
    return 0;
  }

  return (last.x - first.x) / (last.t - first.t);
}

function isDisabledOrReadOnly(element: Element): boolean {
  return element.hasAttribute("data-disabled") || element.hasAttribute("data-readonly");
}

export function Switch({
  className,
  onClick,
  onKeyDown,
  onPointerCancel,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  ...props
}: Readonly<SwitchProps>) {
  const [pressed, setPressed] = useState(false);
  const [dragOffset, setDragOffset] = useState<number | null>(null);
  const [instant, setInstant] = useState(false);
  const dragRef = useRef<Drag | null>(null);
  const swallowUntilRef = useRef(0);

  const endGesture = () => {
    dragRef.current = null;
    setPressed(false);
    setDragOffset(null);
  };

  const handlePointerDown: NonNullable<RootProps["onPointerDown"]> = (event) => {
    onPointerDown?.(event);
    setInstant(false);

    if (event.button !== 0 || isDisabledOrReadOnly(event.currentTarget)) {
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      dragging: false,
      from: event.currentTarget.hasAttribute("data-checked") ? TRAVEL : 0,
      pointerId: event.pointerId,
      samples: [{ t: event.timeStamp, x: event.clientX }],
      startX: event.clientX,
    };
    setPressed(true);
  };

  const handlePointerMove: NonNullable<RootProps["onPointerMove"]> = (event) => {
    onPointerMove?.(event);
    const drag = dragRef.current;

    if (drag === null || drag.pointerId !== event.pointerId) {
      return;
    }

    const dx = event.clientX - drag.startX;

    if (!drag.dragging && Math.abs(dx) <= DRAG_SLOP) {
      return;
    }

    drag.dragging = true;
    drag.samples = [
      ...drag.samples.filter((sample) => event.timeStamp - sample.t <= VELOCITY_WINDOW_MS),
      { t: event.timeStamp, x: event.clientX },
    ];
    setPressed(false);
    setDragOffset(thumbOffset(drag.from + dx));
  };

  const handlePointerUp: NonNullable<RootProps["onPointerUp"]> = (event) => {
    onPointerUp?.(event);
    const drag = dragRef.current;

    if (drag === null || drag.pointerId !== event.pointerId) {
      return;
    }

    endGesture();

    if (!drag.dragging) {
      return;
    }

    const velocity = velocityOf([...drag.samples, { t: event.timeStamp, x: event.clientX }]);
    const position = drag.from + (event.clientX - drag.startX);
    const on = Math.abs(velocity) > FLICK_VELOCITY ? velocity > 0 : position > TRAVEL / 2;
    const checked = event.currentTarget.hasAttribute("data-checked");

    swallowUntilRef.current = event.timeStamp + SWALLOW_MS;

    if (on !== checked) {
      event.currentTarget.click();
    }
  };

  const handlePointerCancel: NonNullable<RootProps["onPointerCancel"]> = (event) => {
    onPointerCancel?.(event);
    endGesture();
  };

  const handleClick: NonNullable<RootProps["onClick"]> = (event) => {
    if (event.isTrusted && event.timeStamp < swallowUntilRef.current) {
      swallowUntilRef.current = 0;
      event.preventDefault();
      event.preventBaseUIHandler();
      return;
    }

    onClick?.(event);
  };

  const handleKeyDown: NonNullable<RootProps["onKeyDown"]> = (event) => {
    onKeyDown?.(event);

    if (event.key === " " || event.key === "Enter") {
      setInstant(true);
    }
  };

  return (
    <BaseSwitch.Root
      className={cn(
        "group/switch flex h-5.25 w-9 shrink-0 cursor-pointer touch-pan-y items-center rounded-full p-0.5",
        touchTarget,
        "bg-control-off transition-colors duration-150 ease-quick data-checked:bg-accent",
        "data-disabled:cursor-not-allowed data-disabled:data-checked:bg-control-locked",
        "data-disabled:data-unchecked:opacity-60",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        "data-instant:transition-none",
        className,
      )}
      data-drag={dragOffset === null ? undefined : ""}
      data-instant={instant ? "" : undefined}
      data-press={pressed ? "" : undefined}
      nativeButton
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onPointerCancel={handlePointerCancel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      render={<button type="button" />}
      {...props}
    >
      <BaseSwitch.Thumb
        className={cn(
          "block size-4.25 rounded-full bg-white shadow-thumb",
          "transition-[width,translate] duration-420 ease-spring",
          "data-checked:translate-x-3.75",
          "group-data-press/switch:w-5.25",
          "group-data-press/switch:duration-160 group-data-press/switch:ease-snap",
          "group-data-press/switch:data-checked:translate-x-2.75",
          "group-data-drag/switch:transition-[width]",
          "group-data-drag/switch:duration-160 group-data-drag/switch:ease-snap",
          "group-data-instant/switch:transition-none",
        )}
        style={dragOffset === null ? undefined : { translate: `${dragOffset}px 0` }}
      />
    </BaseSwitch.Root>
  );
}

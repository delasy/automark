"use client";

import { time } from "@automark/shared/constants";
import { useSyncExternalStore } from "react";
import { createTickClock } from "../lib/tick-clock";

const clock = createTickClock(time.THIRTY_SECONDS);

export function useNowTick(): number {
  return useSyncExternalStore(clock.subscribe, clock.getSnapshot, clock.getServerSnapshot);
}

export function useFormatNow(): number {
  const tick = useNowTick();

  return tick === 0 ? 0 : Math.max(tick, Date.now());
}

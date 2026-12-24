"use client";

import type { Ref } from "react";
import { cn } from "../utils.js";
import { usePresence } from "./Presence.js";

interface ExitBackdropProps {
  isTopmost: boolean;
  ref: Ref<HTMLDivElement>;
  superseded: boolean;
}

export function ExitBackdrop({ isTopmost, ref, superseded }: Readonly<ExitBackdropProps>) {
  const { exiting } = usePresence();

  return exiting && isTopmost ? (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none fixed inset-0 z-100 bg-backdrop",
        superseded ? "invisible" : "",
      )}
      ref={ref}
    />
  ) : null;
}

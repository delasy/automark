"use client";

import { CheckIcon } from "@heroicons/react/24/outline";
import { cn } from "@huglead/ui";
import type { AutosavePhase } from "../../hooks/useAutosave";

const SAVING_LABEL = "Saving…";

const SAVED_LABEL = "Saved";

interface AutosaveStatusLabelProps {
  status: AutosavePhase;
}

function AutosaveStatusLabel({ status }: Readonly<AutosaveStatusLabelProps>) {
  if (status === "idle") {
    return null;
  }

  if (status === "saving") {
    return (
      <span className="animate-swap-in" key="saving">
        {SAVING_LABEL}
      </span>
    );
  }

  return (
    <span className="inline-flex animate-swap-in items-center gap-1" key="saved">
      <CheckIcon aria-hidden="true" className="size-3.5 shrink-0 text-success" strokeWidth={2} />
      {SAVED_LABEL}
    </span>
  );
}

interface AutosaveStatusProps {
  className?: string;
  status: AutosavePhase;
}

export function AutosaveStatus({ className, status }: Readonly<AutosaveStatusProps>) {
  return (
    <span
      aria-live="polite"
      className={cn(
        "inline-flex shrink-0 items-center text-dense/4.5 text-fg-muted",
        "transition-opacity duration-200 ease-quick",
        status === "fading" ? "opacity-0" : "opacity-100",
        className,
      )}
      role="status"
    >
      <AutosaveStatusLabel status={status} />
    </span>
  );
}

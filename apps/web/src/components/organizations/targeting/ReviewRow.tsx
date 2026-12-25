"use client";

import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { Button, cn } from "@huglead/ui";
import { useId, useState, type ComponentType, type ReactNode } from "react";

interface ReviewRowProps {
  children: ReactNode;
  icon: ComponentType<{ className?: string }>;
  name: string;
  problem?: object | null;
  summary: string;
}

export function ReviewRow({
  children,
  icon: Icon,
  name,
  problem = null,
  summary,
}: Readonly<ReviewRowProps>) {
  const panelId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [shownProblem, setShownProblem] = useState(problem);

  if (problem !== shownProblem) {
    setShownProblem(problem);
    setIsOpen(isOpen || problem !== null);
  }

  return (
    <li>
      <Button
        aria-controls={panelId}
        aria-expanded={isOpen}
        className="w-full gap-3 px-2.5 py-3"
        color="neutral"
        onClick={() => setIsOpen(!isOpen)}
        variant="row"
      >
        <Icon className="size-5 shrink-0 text-accent" />
        <span className="flex min-w-0 flex-1 max-sm:flex-col sm:items-baseline sm:gap-3">
          <span className="shrink-0 text-sm/5 font-medium text-fg sm:w-32">{name}</span>
          <span className="min-w-0 truncate text-sm/5 text-fg-muted">{summary}</span>
        </span>
        <ChevronDownIcon
          className={cn(
            "size-4 shrink-0 text-fg-muted motion-safe:transition-transform",
            isOpen ? "rotate-180" : null,
          )}
        />
      </Button>
      <div
        className={cn(
          "flex flex-col gap-5 px-2.5 pt-1 pb-5",
          "[&>:first-child>[data-group-label]]:sr-only",
        )}
        hidden={!isOpen}
        id={panelId}
      >
        {children}
      </div>
    </li>
  );
}

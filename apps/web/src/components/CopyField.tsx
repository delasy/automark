"use client";

import { ClipboardDocumentIcon } from "@heroicons/react/24/outline";
import { ActionHint, Button, cn, Text } from "@huglead/ui";
import { useCopyText, type CopyOutcome } from "../hooks/useCopyText";

interface CopyFieldProps {
  className?: string;
  subject: string;
  text: string;
  variant?: "secondary" | "solid";
}

function outcomeMessage(outcome: CopyOutcome, subject: string): string {
  switch (outcome) {
    case "copied":
      return "Copied";
    case "idle":
      return "";
    case "refused":
      return `Your browser blocked copying. The ${subject} is selected, so copy it by hand.`;
  }
}

export function CopyField({
  className,
  subject,
  text,
  variant = "solid",
}: Readonly<CopyFieldProps>) {
  const { copy, outcome, textRef } = useCopyText<HTMLSpanElement>();

  return (
    <div className={className}>
      <div
        className={cn(
          "flex items-center gap-2 rounded-card bg-bg-elevated py-1.5 pr-1.5 pl-3 sm:pl-3.5",
          "inset-ring inset-ring-border-strong",
        )}
      >
        <span
          className="min-w-0 flex-1 text-dense/5 font-medium wrap-anywhere text-fg sm:text-card/5"
          ref={textRef}
        >
          {text}
        </span>

        <ActionHint className="shrink-0" hint="Copy">
          <Button
            aria-label={`Copy ${subject}`}
            className="size-8 px-0"
            doneLabel=""
            onClick={() => void copy(text)}
            size="sm"
            status={outcome === "copied" ? "success" : "idle"}
            variant={variant}
          >
            <ClipboardDocumentIcon />
          </Button>
        </ActionHint>
      </div>

      <Text className={cn(outcome === "refused" ? "mt-2 text-fg-soft" : "sr-only")} role="status">
        {outcomeMessage(outcome, subject)}
      </Text>
    </div>
  );
}

"use client";

import { Button, cn, Text } from "@huglead/ui";
import { useRef, useState } from "react";
import { copyText } from "../../lib/clipboard";

type CopyOutcome = "copied" | "idle" | "refused";

interface ConnectCopyFieldProps {
  subject: string;
  text: string;
  variant?: "secondary" | "solid";
}

const COPIED_LABEL = "Copied";

function outcomeMessage(outcome: CopyOutcome, subject: string): string {
  switch (outcome) {
    case "copied":
      return COPIED_LABEL;
    case "idle":
      return "";
    case "refused":
      return `Your browser blocked copying. The ${subject} is selected, so copy it by hand.`;
  }
}

export function ConnectCopyField({
  subject,
  text,
  variant = "solid",
}: Readonly<ConnectCopyFieldProps>) {
  const textRef = useRef<HTMLSpanElement>(null);
  const [outcome, setOutcome] = useState<CopyOutcome>("idle");

  const handleCopy = async () => {
    setOutcome("idle");

    if (await copyText(text)) {
      setOutcome("copied");
      return;
    }

    if (textRef.current !== null) {
      window.getSelection()?.selectAllChildren(textRef.current);
    }

    setOutcome("refused");
  };

  return (
    <div className="mt-2.5 max-sm:-ml-9.25">
      <div
        className={cn(
          "flex max-w-100 items-center gap-2 rounded-card bg-bg-elevated py-1.5 pr-1.5 pl-3 sm:pl-3.5",
          "inset-ring inset-ring-border-strong",
        )}
      >
        <span
          className="min-w-0 flex-1 text-dense/5 font-medium wrap-anywhere text-fg sm:text-card/5"
          ref={textRef}
        >
          {text}
        </span>

        <Button
          className="w-23"
          doneLabel={COPIED_LABEL}
          onClick={() => void handleCopy()}
          size="sm"
          status={outcome === "copied" ? "success" : "idle"}
          variant={variant}
        >
          Copy <span className="sr-only">{subject}</span>
        </Button>
      </div>

      <Text className={cn(outcome === "refused" ? "mt-2 text-fg-soft" : "sr-only")} role="status">
        {outcomeMessage(outcome, subject)}
      </Text>
    </div>
  );
}

"use client";

import { MCP_URL } from "@huglead/shared/constants";
import { Button, cn, Text } from "@huglead/ui";
import { useRef, useState } from "react";
import { copyText } from "../../lib/clipboard";
import { marketingPhoneTargetClassName } from "../marketing/marketing-layout.constant";
import { marketingSurfaceClassName } from "../marketing/marketing-surface.constant";

type CopyOutcome = "copied" | "idle" | "refused";

const COPIED_LABEL = "Copied";

const outcomeMessages: Record<CopyOutcome, string> = {
  copied: COPIED_LABEL,
  idle: "",
  refused: "Your browser blocked copying. The URL is selected, so copy it by hand.",
};

export function ConnectUrl() {
  const urlRef = useRef<HTMLElement>(null);
  const [outcome, setOutcome] = useState<CopyOutcome>("idle");

  const handleCopy = async () => {
    setOutcome("idle");

    if (await copyText(MCP_URL)) {
      setOutcome("copied");
      return;
    }

    if (urlRef.current !== null) {
      window.getSelection()?.selectAllChildren(urlRef.current);
    }

    setOutcome("refused");
  };

  return (
    <div className="flex flex-col gap-2">
      <div
        className={cn(
          marketingSurfaceClassName,
          "flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 sm:pl-6",
        )}
      >
        <code
          className="min-w-0 font-mono text-lg/7 font-medium wrap-anywhere text-fg sm:text-2xl/8"
          ref={urlRef}
        >
          {MCP_URL}
        </code>

        <Button
          className={cn("max-sm:w-full sm:min-w-28", marketingPhoneTargetClassName)}
          cta
          doneLabel={COPIED_LABEL}
          onClick={() => void handleCopy()}
          size="lg"
          status={outcome === "copied" ? "success" : "idle"}
        >
          Copy
        </Button>
      </div>

      <Text className={cn(outcome === "refused" ? "text-fg-muted" : "sr-only")} role="status">
        {outcomeMessages[outcome]}
      </Text>
    </div>
  );
}

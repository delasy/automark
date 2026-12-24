"use client";

import { LinkIcon } from "@heroicons/react/24/outline";
import { MCP_URL } from "@huglead/shared/constants";
import { Button, cn, Text } from "@huglead/ui";
import { useRef, useState } from "react";
import { copyText } from "../../lib/clipboard";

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
    <div className="mt-6 flex w-full max-w-170 flex-col gap-2.5 md:mt-8">
      <div
        className={cn(
          "flex flex-col gap-3.5 rounded-feature bg-bg p-4 shadow-popover",
          "sm:h-19 sm:flex-row sm:items-center sm:py-0 sm:pl-4.5",
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-3.5">
          <span
            className={cn(
              "flex size-10.5 shrink-0 items-center justify-center rounded-card bg-accent-wash",
            )}
          >
            <LinkIcon aria-hidden="true" className="size-5.25 text-accent" />
          </span>
          <code
            className={cn(
              "min-w-0 font-sans text-lg/6 font-medium tracking-snug wrap-anywhere text-fg",
              "sm:text-title/7",
            )}
            ref={urlRef}
          >
            {MCP_URL}
          </code>
        </div>

        <Button
          className="max-sm:w-full sm:w-28"
          doneLabel={COPIED_LABEL}
          onClick={() => void handleCopy()}
          size="lg"
          status={outcome === "copied" ? "success" : "idle"}
        >
          Copy
        </Button>
      </div>

      <Text
        className={cn(outcome === "refused" ? "text-center text-balance text-fg-soft" : "sr-only")}
        role="status"
      >
        {outcomeMessages[outcome]}
      </Text>
    </div>
  );
}

"use client";

import { xHandle } from "@huglead/shared/utils";
import { Button, cn, Text } from "@huglead/ui";
import { useRef, useState } from "react";
import { useCompanyXAccount } from "../../../hooks/useCompanyXAccount";
import { xAccountText } from "../../../lib/company-search";
import { missingLinkText, type Competitor } from "../../../lib/competitors";
import { PastedLinkField } from "./PastedLinkField";

interface CompetitorXAccountProps {
  canSearch: boolean;
  competitor: Competitor;
  isWanted: boolean;
  onAdd: (xHandle: string) => void;
  onTypeIn: () => void;
  organizationId: string;
}

export function CompetitorXAccount({
  canSearch,
  competitor,
  isWanted,
  onAdd,
  onTypeIn,
  organizationId,
}: Readonly<CompetitorXAccountProps>) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<"asked" | "idle" | "typing">("idle");
  const isTyping = step === "typing";
  const isActive = canSearch && !isTyping && (isWanted || step === "asked");
  const search = useCompanyXAccount({ competitor, isActive, organizationId });
  const found = search.status === "found" ? search.xHandle : null;
  const isUnanswered = search.status === "idle" || search.status === "searching";
  const { name } = competitor;

  const handleFind = () => {
    setStep("asked");
    rootRef.current?.focus({ preventScroll: true });
  };

  const handleTypeIn = () => {
    setStep("typing");
    onTypeIn();
  };

  return (
    <div className="flex flex-col gap-2 outline-none" ref={rootRef} tabIndex={-1}>
      <div
        className={cn(
          "flex flex-wrap items-center gap-x-2 gap-y-1",
          found === null ? null : "mt-1.5",
        )}
      >
        <Text className="text-dense/4.5 text-fg-muted" role="status">
          {found === null ? (
            (xAccountText(search) ?? missingLinkText.x)
          ) : (
            <>
              Is{" "}
              <a
                className="font-medium wrap-anywhere text-accent hover:underline"
                href={`https://x.com/${found}`}
                rel="noreferrer"
                target="_blank"
              >
                @{found}
              </a>{" "}
              its X account?
            </>
          )}
        </Text>
        {found === null ? null : (
          <>
            <Button
              aria-label={`Add @${found} to ${name}`}
              color="neutral"
              onClick={() => onAdd(found)}
              size="sm"
              variant="outline"
            >
              Add
            </Button>
            <Button
              aria-label={`@${found} is not the X account of ${name}`}
              onClick={handleTypeIn}
              size="sm"
              variant="link"
            >
              No
            </Button>
          </>
        )}
        {canSearch && search.status === "idle" && !isTyping ? (
          <Button
            aria-label={`Find the X account of ${name}`}
            onClick={handleFind}
            size="sm"
            variant="link"
          >
            Find it
          </Button>
        ) : null}
        {found === null && !isTyping && (!canSearch || !isUnanswered) ? (
          <Button
            aria-label={`Type the X account of ${name}`}
            onClick={handleTypeIn}
            size="sm"
            variant="link"
          >
            Type it in
          </Button>
        ) : null}
      </div>
      {isTyping ? (
        <PastedLinkField
          autoFocus
          label={`X account of ${name}`}
          onPasted={onAdd}
          placeholder="@acme"
          read={xHandle}
          refusal="Use an X account, such as @acme."
        />
      ) : null}
    </div>
  );
}

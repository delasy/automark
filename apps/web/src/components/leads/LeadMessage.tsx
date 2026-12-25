"use client";

import { ArrowTopRightOnSquareIcon } from "@heroicons/react/24/outline";
import type { LeadMessageDto, LeadStatus } from "@huglead/shared/dtos";
import { Button, Chip, cn, Text } from "@huglead/ui";
import type { ChangeLead } from "../../hooks/useChangeLead";
import { useCopyText, type CopyOutcome } from "../../hooks/useCopyText";
import { messageLink } from "../../lib/lead-labels";

interface LeadMessageProps {
  changeLead: ChangeLead;
  message: LeadMessageDto;
  status: LeadStatus;
}

const COPIED_LABEL = "Copied";

function copyNote(outcome: CopyOutcome): string {
  switch (outcome) {
    case "copied":
      return COPIED_LABEL;
    case "idle":
      return "";
    case "refused":
      return "Your browser blocked copying. The message is selected, so copy it by hand.";
  }
}

export function LeadMessage({ changeLead, message, status }: Readonly<LeadMessageProps>) {
  const { channel, sendTo, sent, subject, text } = message;
  const { copy, outcome, textRef } = useCopyText<HTMLDivElement>();
  const { change, statusOf } = changeLead;
  const link = messageLink(message);

  return (
    <>
      <div className="rounded-card bg-bg-elevated px-3.5 py-3 inset-ring inset-ring-border">
        {subject === null ? null : (
          <Text className="mb-2 wrap-anywhere">
            <span className="text-fg-muted">Subject: </span>
            {subject}
          </Text>
        )}
        <div className="text-sm/5.5 wrap-anywhere whitespace-pre-line text-fg" ref={textRef}>
          {text}
        </div>
      </div>

      {sendTo === null && !sent ? (
        <Text className="mt-2 text-fg-muted">We don&apos;t know who to send it to.</Text>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          className="w-24"
          doneLabel={COPIED_LABEL}
          onClick={() => void copy(text)}
          status={outcome === "copied" ? "success" : "idle"}
        >
          Copy
        </Button>
        {link === null ? null : (
          <Button
            color="neutral"
            href={link.href}
            rel="noopener noreferrer"
            target="_blank"
            variant="outline"
          >
            {link.label}
            <ArrowTopRightOnSquareIcon aria-hidden="true" />
          </Button>
        )}
        {sent ? (
          <Chip className="ml-auto" color="success">
            Sent
          </Chip>
        ) : null}
        {status === "ready" ? (
          <Button
            className="ml-auto"
            color="neutral"
            failedLabel="Try again"
            onClick={() => change({ channel, type: "mark_sent" })}
            status={statusOf("mark_sent")}
            variant="plain"
          >
            Mark as sent
          </Button>
        ) : null}
      </div>

      {sent && status === "contacted" ? (
        <div className="mt-3 flex items-center gap-1 text-dense/4.75 text-fg-muted">
          Not sent after all?
          <Button
            color="neutral"
            failedLabel="Try again"
            onClick={() => change({ type: "undo_sent" })}
            size="xs"
            status={statusOf("undo_sent")}
            variant="plain"
          >
            Undo
          </Button>
        </div>
      ) : null}

      <Text className={cn(outcome === "refused" ? "mt-2 text-fg-soft" : "sr-only")} role="status">
        {copyNote(outcome)}
      </Text>
    </>
  );
}

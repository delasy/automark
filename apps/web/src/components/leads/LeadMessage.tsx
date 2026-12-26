"use client";

import { ArrowTopRightOnSquareIcon } from "@heroicons/react/24/outline";
import type { LeadMessageDto, LeadStatus } from "@huglead/shared/dtos";
import { Button, Chip, cn, Text } from "@huglead/ui";
import type { ChangeLead } from "../../hooks/useChangeLead";
import { useCopyText, type CopyOutcome } from "../../hooks/useCopyText";
import { messageLink } from "../../lib/lead-labels";
import { MessageBubble } from "./MessageBubble";

interface LeadMessageProps {
  changeLead: ChangeLead;
  message: LeadMessageDto;
  noRecipientNote: string;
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

export function LeadMessage({
  changeLead,
  message,
  noRecipientNote,
  status,
}: Readonly<LeadMessageProps>) {
  const { channel, sendTo, sent, text } = message;
  const { copy, outcome, textRef } = useCopyText<HTMLDivElement>();
  const { change, statusOf } = changeLead;
  const link = messageLink(message);

  return (
    <>
      <MessageBubble message={message} textRef={textRef} />

      {sendTo === null && !sent ? (
        <Text className="mt-2 text-fg-muted">{noRecipientNote}</Text>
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

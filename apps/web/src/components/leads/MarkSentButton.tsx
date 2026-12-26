"use client";

import type { MarkLeadSentBody } from "@huglead/shared/dtos";
import { Button } from "@huglead/ui";
import type { ChangeLead } from "../../hooks/useChangeLead";

interface MarkSentButtonProps {
  changeLead: ChangeLead;
  className?: string;
  message: MarkLeadSentBody;
}

export function MarkSentButton({
  changeLead: { change, statusOf },
  className,
  message,
}: Readonly<MarkSentButtonProps>) {
  return (
    <Button
      className={className}
      color="neutral"
      failedLabel="Try again"
      onClick={() => change({ message, type: "mark_sent" })}
      status={statusOf("mark_sent")}
      variant="plain"
    >
      Mark as sent
    </Button>
  );
}

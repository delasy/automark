import type { LeadMessageDto } from "@huglead/shared/dtos";
import { Text } from "@huglead/ui";
import type { Ref } from "react";

interface MessageBubbleProps {
  message: Pick<LeadMessageDto, "subject" | "text">;
  textRef?: Ref<HTMLDivElement>;
}

export function MessageBubble({
  message: { subject, text },
  textRef,
}: Readonly<MessageBubbleProps>) {
  return (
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
  );
}

"use client";

import type { MessagePreviewDto, PreviewChoiceDto } from "@huglead/shared/dtos";
import { cn, LabeledField, Select, type SelectOption, Text } from "@huglead/ui";
import { messageChannelLabels, sourceNameList, UNKNOWN } from "../../../lib/lead-labels";
import { templateIssueLines } from "../../../lib/template-labels";
import { MessageBubble } from "../../leads/MessageBubble";
import { MessageTabs } from "../../leads/MessageTabs";
import { LoadErrorRetry } from "../../LoadErrorRetry";

const LEAD_ID = "message-preview-lead";

interface TemplatePreviewProps {
  chosenLeadId: string | null;
  emptyNote: string | null;
  hasFailed: boolean;
  onChooseLead: (leadId: string | null) => void;
  onRetry: () => void;
  preview: MessagePreviewDto | undefined;
}

function toOption({ id, isReached, name, source }: PreviewChoiceDto): SelectOption {
  const found = source === null ? undefined : sourceNameList([source]);
  return { hint: isReached ? found : "No message", label: name ?? UNKNOWN, value: id };
}

export function TemplatePreview({
  chosenLeadId,
  emptyNote,
  hasFailed,
  onChooseLead,
  onRetry,
  preview,
}: Readonly<TemplatePreviewProps>) {
  if (emptyNote !== null) {
    return <PreviewNote>{emptyNote}</PreviewNote>;
  }

  if (hasFailed) {
    return (
      <div>
        <LoadErrorRetry message="We couldn't load the preview." onRetry={onRetry} />
      </div>
    );
  }

  if (preview === undefined) {
    return (
      <div aria-hidden="true" className="flex flex-col gap-3">
        <span className="skeleton mt-6.75 h-10 w-full rounded-control" />
        <span className="skeleton h-24 w-full rounded-card" />
      </div>
    );
  }

  const { choices, lead } = preview;

  if (lead === null) {
    return <PreviewNote>The preview needs a lead. It appears with your first one.</PreviewNote>;
  }

  const shownLeadId = chosenLeadId ?? lead.id;
  const isSwitching = shownLeadId !== lead.id;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <LabeledField
        htmlFor={LEAD_ID}
        label="What this lead gets"
        status={
          isSwitching ? <Text className="text-dense/4.5 text-fg-muted">Loading…</Text> : undefined
        }
      >
        <Select
          id={LEAD_ID}
          onValueChange={onChooseLead}
          options={choices.map(toOption)}
          value={shownLeadId}
        />
      </LabeledField>
      <div
        aria-busy={isSwitching}
        className={cn("transition-opacity", isSwitching ? "opacity-50" : null)}
      >
        <LeadPreview lead={lead} />
      </div>
    </div>
  );
}

interface LeadPreviewProps {
  lead: NonNullable<MessagePreviewDto["lead"]>;
}

function LeadPreview({
  lead: { isDisclosureAdded, messages, templateIssue },
}: Readonly<LeadPreviewProps>) {
  const [best] = messages;

  return (
    <div>
      {messages.length === 1 && best !== undefined ? (
        <Text className="mb-2 text-dense/4.5 text-fg-muted">
          {messageChannelLabels[best.channel]}
        </Text>
      ) : null}

      <MessageTabs messages={messages}>
        {(message) => (
          <>
            <MessageBubble message={message} />
            {message.channel === "reply" && isDisclosureAdded ? (
              <Text className="mt-2 text-dense/4.5 text-fg-muted">
                Huglead adds the last line. A public reply that names your product or has a link has
                to say it is yours.
              </Text>
            ) : null}
          </>
        )}
      </MessageTabs>

      {templateIssue === null ? null : (
        <Text className="mt-2 text-fg-soft first:mt-0">
          {templateIssueLines(templateIssue).join(" ")}
        </Text>
      )}
    </div>
  );
}

interface PreviewNoteProps {
  children: string;
}

function PreviewNote({ children }: Readonly<PreviewNoteProps>) {
  return (
    <div className="grid min-h-32 place-items-center rounded-card bg-bg-elevated px-6 py-8 text-center">
      <Text className="text-pretty text-fg-muted">{children}</Text>
    </div>
  );
}

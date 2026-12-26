"use client";

import { routes } from "@huglead/shared/constants";
import type { LeadDetailsDto, LeadStatus, TemplateIssueDto } from "@huglead/shared/dtos";
import { Link, Text } from "@huglead/ui";
import type { ChangeLead } from "../../hooks/useChangeLead";
import { messageChannelLabels } from "../../lib/lead-labels";
import { noRecipientNote } from "../../lib/lead-position";
import { templateIssueLines } from "../../lib/template-labels";
import { useActiveOrganization } from "../../providers/ActiveOrganizationProvider";
import { LeadMessage } from "./LeadMessage";
import { LeadPanelSection } from "./LeadPanelSection";
import { MarkSentButton } from "./MarkSentButton";
import { MessageTabs } from "./MessageTabs";
import { UndoSentRow } from "./UndoSentRow";

interface LeadMessagesProps {
  changeLead: ChangeLead;
  lead: LeadDetailsDto;
}

const TITLE = "Suggested message";

function noMessageNote(status: LeadStatus): string {
  switch (status) {
    case "hidden":
      return "This lead works at your company or doesn't match your targeting, so there is no message.";
    case "new":
      return "Huglead is writing it. This usually takes a minute. If it takes longer, Huglead keeps trying.";
    default:
      return "There is no message for this lead.";
  }
}

interface TemplateIssueNoteProps {
  issue: TemplateIssueDto;
}

function TemplateIssueNote({ issue }: Readonly<TemplateIssueNoteProps>) {
  const { slug } = useActiveOrganization();

  return (
    <Text className="text-fg-muted">
      {templateIssueLines(issue).join(" ")}{" "}
      <Link href={routes.organizationMessages(slug)}>Open the template</Link>
    </Text>
  );
}

export function LeadMessages({ changeLead, lead }: Readonly<LeadMessagesProps>) {
  const { messages, status, templateIssue } = lead;
  const [best] = messages;

  if (best === undefined) {
    return (
      <LeadPanelSection title={TITLE}>
        {templateIssue === null ? (
          <Text className="text-fg-muted">{noMessageNote(status)}</Text>
        ) : (
          <TemplateIssueNote issue={templateIssue} />
        )}
        {status === "ready" ? (
          <MarkSentButton changeLead={changeLead} className="mt-1.5 -ml-3.5" message={{}} />
        ) : null}
        {status === "contacted" ? <UndoSentRow changeLead={changeLead} /> : null}
      </LeadPanelSection>
    );
  }

  return (
    <LeadPanelSection title={messages.length === 1 ? messageChannelLabels[best.channel] : TITLE}>
      <MessageTabs messages={messages}>
        {(message) => (
          <LeadMessage
            changeLead={changeLead}
            message={message}
            noRecipientNote={noRecipientNote(lead)}
            status={status}
          />
        )}
      </MessageTabs>
      {status === "contacted" && !messages.some(({ sent }) => sent) ? (
        <UndoSentRow changeLead={changeLead} />
      ) : null}
    </LeadPanelSection>
  );
}

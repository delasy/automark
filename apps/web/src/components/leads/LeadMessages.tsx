"use client";

import type { LeadDetailsDto, LeadStatus, MessageChannel } from "@huglead/shared/dtos";
import { Tabs, TabsList, TabsPanel, TabsTab, Text } from "@huglead/ui";
import type { ChangeLead } from "../../hooks/useChangeLead";
import { messageChannelLabels } from "../../lib/lead-labels";
import { LeadMessage } from "./LeadMessage";
import { LeadPanelSection } from "./LeadPanelSection";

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

export function LeadMessages({ changeLead, lead }: Readonly<LeadMessagesProps>) {
  const { messages, status } = lead;
  const [best] = messages;

  if (best === undefined) {
    return (
      <LeadPanelSection title={TITLE}>
        <Text className="text-fg-muted">{noMessageNote(status)}</Text>
      </LeadPanelSection>
    );
  }

  const messageOf = (channel: MessageChannel) => {
    const message = messages.find((candidate) => candidate.channel === channel) ?? best;

    return <LeadMessage changeLead={changeLead} message={message} status={status} />;
  };

  return (
    <LeadPanelSection title={messages.length === 1 ? messageChannelLabels[best.channel] : TITLE}>
      {messages.length === 1 ? (
        messageOf(best.channel)
      ) : (
        <Tabs defaultValue={best.channel} variant="pill">
          <TabsList aria-label="Where to send it" className="mb-3">
            {messages.map(({ channel }) => (
              <TabsTab key={channel} value={channel}>
                {messageChannelLabels[channel]}
              </TabsTab>
            ))}
          </TabsList>
          {messages.map(({ channel }) => (
            <TabsPanel key={channel} value={channel}>
              {messageOf(channel)}
            </TabsPanel>
          ))}
        </Tabs>
      )}
    </LeadPanelSection>
  );
}

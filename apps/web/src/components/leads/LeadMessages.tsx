"use client";

import type { LeadDetailsDto, MessageChannel } from "@huglead/shared/dtos";
import { Tabs, TabsList, TabsPanel, TabsTab, Text } from "@huglead/ui";
import { messageChannelLabels } from "../../lib/lead-labels";
import { LeadMessage } from "./LeadMessage";
import { LeadPanelSection } from "./LeadPanelSection";

interface LeadMessagesProps {
  lead: LeadDetailsDto;
  organizationId: string;
}

const TITLE = "Suggested message";

export function LeadMessages({ lead, organizationId }: Readonly<LeadMessagesProps>) {
  const { id, messages, status } = lead;
  const [best] = messages;

  if (best === undefined) {
    return (
      <LeadPanelSection title={TITLE}>
        <Text className="text-fg-muted">
          {status === "new"
            ? "Huglead is writing it. This takes a minute."
            : "There is no message for this lead."}
        </Text>
      </LeadPanelSection>
    );
  }

  const messageOf = (channel: MessageChannel) => {
    const message = messages.find((candidate) => candidate.channel === channel) ?? best;

    return (
      <LeadMessage
        canMarkSent={status === "ready"}
        leadId={id}
        message={message}
        organizationId={organizationId}
      />
    );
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

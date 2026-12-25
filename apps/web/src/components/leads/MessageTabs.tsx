import type { LeadMessageDto } from "@huglead/shared/dtos";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@huglead/ui";
import type { ReactNode } from "react";
import { messageChannelLabels } from "../../lib/lead-labels";

interface MessageTabsProps {
  children: (message: LeadMessageDto) => ReactNode;
  messages: readonly LeadMessageDto[];
}

export function MessageTabs({ children, messages }: Readonly<MessageTabsProps>) {
  const [best] = messages;

  if (best === undefined || messages.length === 1) {
    return best === undefined ? null : children(best);
  }

  const channels = messages.map(({ channel }) => channel).toSorted();

  return (
    <Tabs defaultValue={best.channel} key={channels.join()} variant="pill">
      <TabsList aria-label="Where to send it" className="mb-3">
        {messages.map(({ channel }) => (
          <TabsTab key={channel} value={channel}>
            {messageChannelLabels[channel]}
          </TabsTab>
        ))}
      </TabsList>
      {messages.map((message) => (
        <TabsPanel key={message.channel} value={message.channel}>
          {children(message)}
        </TabsPanel>
      ))}
    </Tabs>
  );
}

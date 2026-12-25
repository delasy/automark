import { type LeadWithContext, MessageChannel, type SignalGradeWithSignal } from "@huglead/db";
import { leadChannels } from "./drafting/channels.js";
import { parseWebUrl } from "./web-url.js";

export function profileUrlOf({
  person,
  personKey,
}: Pick<LeadWithContext, "person" | "personKey">): string | null {
  return person?.profileUrl ?? (parseWebUrl(personKey) === null ? null : personKey);
}

export function topGradeOf(
  { topSignalId }: Pick<LeadWithContext, "topSignalId">,
  grades: readonly SignalGradeWithSignal[],
): SignalGradeWithSignal | undefined {
  return grades.find(({ signalId }) => signalId === topSignalId);
}

export function whyNowOf(
  lead: Pick<LeadWithContext, "topSignalId">,
  grades: readonly SignalGradeWithSignal[],
): string | null {
  const reasons = [topGradeOf(lead, grades), ...grades].map((grade) => grade?.whyNow);
  return reasons.find(Boolean) ?? null;
}

type LeadMessage = NonNullable<LeadWithContext["messages"][MessageChannel]>;

export interface ChannelMessage extends LeadMessage {
  channel: MessageChannel;
  sendTo: string | null;
}

export function messagesOf(lead: LeadWithContext): ChannelMessage[] {
  const addresses = new Map(leadChannels(lead).map(({ channel, sendTo }) => [channel, sendTo]));
  const bestFirst = Object.values(MessageChannel).toSorted(
    (left, right) => Number(right === lead.channel) - Number(left === lead.channel),
  );

  return bestFirst.flatMap((channel) => {
    const message = lead.messages[channel];
    return message === undefined
      ? []
      : [{ ...message, channel, sendTo: addresses.get(channel) ?? null }];
  });
}

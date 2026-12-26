import type {
  LeadMessageDto,
  LeadStatus,
  MessageChannel,
  SignalKind,
  SignalSource,
} from "@huglead/shared/dtos";
import type { ChipProps } from "@huglead/ui";

interface SignalLabelInput {
  kind: SignalKind;
  source: SignalSource;
}

export const UNKNOWN = "Unknown";

export const sourceNames: Record<SignalSource, string> = {
  linkedin: "LinkedIn",
  reddit: "Reddit",
  web: "the web",
  x: "X",
};

export const leadStatusLabels: Record<LeadStatus, string> = {
  new: "Preparing",
  ready: "Ready",
  contacted: "Contacted",
  replied: "Replied",
  meeting: "Meeting",
  won: "Won",
  rejected: "Rejected",
  hidden: "Hidden",
};

export const leadStatusColors: Record<LeadStatus, NonNullable<ChipProps["color"]>> = {
  new: "neutral",
  ready: "accent",
  contacted: "neutral",
  replied: "success",
  meeting: "success",
  won: "success",
  rejected: "danger",
  hidden: "neutral",
};

const signalKindLabels: Record<SignalKind, string> = {
  asking: "Asked",
  complaining: "Complained",
  describing: "Described the problem",
  engaging: "Engaged with a competitor",
  engaging_own: "Engaged with you",
  hiring: "Hiring",
  funding: "Raised funding",
  launch: "Launched something new",
  job_change: "Started a new role",
};

const WRITTEN_KINDS: ReadonlySet<SignalKind> = new Set(["asking", "complaining", "describing"]);

const nameList = new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" });

export function sourceNameList(sources: readonly SignalSource[]): string {
  return nameList.format(sources.map((source) => sourceNames[source]));
}

export function signalLabel({ kind, source }: SignalLabelInput): string {
  const label = signalKindLabels[kind];
  return WRITTEN_KINDS.has(kind) ? `${label} on ${sourceNames[source]}` : label;
}

export function sourceLinkLabel(source: SignalSource): string {
  return source === "web" ? "Open page" : `Open on ${sourceNames[source]}`;
}

export const messageChannelLabels: Record<MessageChannel, string> = {
  direct: "Direct message",
  reply: "Public reply",
  email: "Email",
};

const messageLinkLabels: Record<MessageChannel, string> = {
  direct: "Open profile",
  reply: "Open post",
  email: "Open email",
};

export interface MessageLink {
  href: string;
  label: string;
}

export function messageLink({
  channel,
  sendTo,
  subject,
}: Pick<LeadMessageDto, "channel" | "sendTo" | "subject">): MessageLink | null {
  if (sendTo === null) {
    return null;
  }

  const email = `mailto:${sendTo}?subject=${encodeURIComponent(subject ?? "")}`;
  return { href: channel === "email" ? email : sendTo, label: messageLinkLabels[channel] };
}

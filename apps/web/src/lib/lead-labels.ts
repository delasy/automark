import type { LeadStatus, SignalKind, SignalSource } from "@huglead/shared/dtos";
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
};

export const leadStatusColors: Record<LeadStatus, NonNullable<ChipProps["color"]>> = {
  new: "neutral",
  ready: "accent",
  contacted: "neutral",
  replied: "success",
  meeting: "success",
  won: "success",
  rejected: "danger",
};

const signalKindLabels: Record<SignalKind, string> = {
  asking: "Asked",
  complaining: "Complained",
  describing: "Described the problem",
  engaging: "Engaged with a competitor",
  hiring: "Hiring",
  funding: "Raised funding",
  launch: "Launched something new",
  job_change: "Started a new role",
};

const WRITTEN_KINDS: ReadonlySet<SignalKind> = new Set(["asking", "complaining", "describing"]);

export function signalLabel({ kind, source }: SignalLabelInput): string {
  const label = signalKindLabels[kind];
  return WRITTEN_KINDS.has(kind) ? `${label} on ${sourceNames[source]}` : label;
}

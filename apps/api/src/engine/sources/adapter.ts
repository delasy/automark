import type { SignalKind, SignalQuery, SignalSource } from "@huglead/db";
import type { ProviderUsageInput } from "../usage.js";

export interface NewSignal {
  externalId: string;
  kind: SignalKind;
  url: string;
  authorName: string | null;
  authorHandle: string | null;
  authorProfileUrl: string | null;
  authorMemberUrl?: string | null;
  authorHeadline: string | null;
  companyName: string | null;
  companyDomain: string | null;
  text: string;
  parentUrl: string | null;
  postedAt: Date;
}

export interface CollectTurn {
  delaySeconds: number;
  externalRunId: string;
}

export interface PollResult {
  collectNext?: CollectTurn;
  signals: NewSignal[];
  cursor: string | null;
  isPartial?: boolean;
  usage: ProviderUsageInput;
}

export interface SignalSourceAdapter {
  source: SignalSource;
  poll(query: SignalQuery, since: Date): Promise<PollResult>;
  collect?(query: SignalQuery, externalRunId: string): Promise<PollResult | null>;
}

export interface SignalSourceLifecycle {
  start(query: SignalQuery): Promise<void>;
  stop(query: SignalQuery): Promise<void>;
  check?(): Promise<void>;
}

export interface SignalSourceModule {
  adapter: SignalSourceAdapter;
  lifecycle?: SignalSourceLifecycle;
}

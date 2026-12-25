import { type Signal, SignalKind, SignalSource } from "@huglead/db";
import { engineConstants } from "../constants.js";
import { hasWords } from "../fingerprint.js";
import { BUYER_KINDS } from "../profile/searches.js";
import { hasOwnWords } from "../sources/engagement.js";

type ScoredSignal = Pick<
  Signal,
  "authorHeadline" | "companyName" | "externalId" | "kind" | "postedAt"
>;

export interface JudgedSignal {
  company: string | null;
  fit: number;
  intent: number;
}

const { describedNeedIntent, notBuyerMaxIntent, postAgeLoss, scoreWeights, signalMaxAgeMs } =
  engineConstants;

const POST_KINDS: ReadonlySet<SignalKind> = new Set<SignalKind>(BUYER_KINDS);

export const ENGAGING_KINDS: ReadonlySet<SignalKind> = new Set<SignalKind>([
  SignalKind.engaging,
  SignalKind.engaging_own,
]);

export const EVENT_KINDS: ReadonlySet<SignalKind> = new Set<SignalKind>([
  ...ENGAGING_KINDS,
  SignalKind.funding,
  SignalKind.hiring,
  SignalKind.job_change,
]);

export function isPost({ kind }: Pick<Signal, "kind">): boolean {
  return POST_KINDS.has(kind);
}

export function isStatedFact({ kind, source }: Pick<Signal, "kind" | "source">): boolean {
  return (
    source === SignalSource.linkedin &&
    (kind === SignalKind.job_change || kind === SignalKind.hiring)
  );
}

export function hasNoWordsOfNeed(signal: Pick<Signal, "externalId" | "kind" | "source">): boolean {
  return isStatedFact(signal) || (ENGAGING_KINDS.has(signal.kind) && !hasOwnWords(signal));
}

function engagementIntent({ intent }: JudgedSignal, signal: ScoredSignal): number {
  const isKnown = [signal.authorHeadline, signal.companyName].some(hasWords);
  const counted = isKnown ? describedNeedIntent : 0;

  return hasOwnWords(signal) ? Math.max(intent, counted) : counted;
}

function countedIntent(judged: JudgedSignal, signal: ScoredSignal): number {
  const { company, intent } = judged;
  const { authorHeadline, companyName, kind } = signal;

  if (ENGAGING_KINDS.has(kind)) {
    return engagementIntent(judged, signal);
  }

  const isBuyingEvent =
    EVENT_KINDS.has(kind) &&
    intent > notBuyerMaxIntent &&
    [authorHeadline, companyName, company].some(hasWords);

  return isBuyingEvent ? Math.max(intent, describedNeedIntent) : intent;
}

function ageLoss(signal: ScoredSignal, gradedAt: Date): number {
  const { freshForMs, max } = postAgeLoss;
  const staleForMs = gradedAt.getTime() - signal.postedAt.getTime() - freshForMs;
  const share = Math.min(Math.max(staleForMs / (signalMaxAgeMs - freshForMs), 0), 1);

  return isPost(signal) ? max * share : 0;
}

export function leadScore(judged: JudgedSignal, signal: ScoredSignal, gradedAt: Date): number {
  const exact =
    countedIntent(judged, signal) * scoreWeights.intent +
    judged.fit * scoreWeights.fit -
    ageLoss(signal, gradedAt);

  return Math.max(Math.floor(Math.round(exact * 10) / 10), 0);
}

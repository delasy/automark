import { type Signal, SignalKind, SignalSource } from "@huglead/db";
import { engineConstants } from "../constants.js";
import { hasWords } from "../fingerprint.js";

type ScoredSignal = Pick<Signal, "authorHeadline" | "companyName" | "kind">;

export interface JudgedSignal {
  company: string | null;
  fit: number;
  intent: number;
}

const { describedNeedIntent, notBuyerMaxIntent, scoreWeights } = engineConstants;

export const EVENT_KINDS: ReadonlySet<SignalKind> = new Set<SignalKind>([
  SignalKind.engaging,
  SignalKind.funding,
  SignalKind.hiring,
  SignalKind.job_change,
]);

export function isStatedFact({ kind, source }: Pick<Signal, "kind" | "source">): boolean {
  return (
    source === SignalSource.linkedin &&
    (kind === SignalKind.job_change || kind === SignalKind.hiring)
  );
}

function countedIntent(
  { company, intent }: JudgedSignal,
  { authorHeadline, companyName, kind }: ScoredSignal,
): number {
  const isBuyingEvent =
    EVENT_KINDS.has(kind) &&
    intent > notBuyerMaxIntent &&
    [authorHeadline, companyName, company].some(hasWords);

  return isBuyingEvent ? Math.max(intent, describedNeedIntent) : intent;
}

export function leadScore(judged: JudgedSignal, signal: ScoredSignal): number {
  const exact = countedIntent(judged, signal) * scoreWeights.intent + judged.fit * scoreWeights.fit;

  return Math.floor(Math.round(exact * 10) / 10);
}

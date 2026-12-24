import { type Signal, SignalKind } from "@huglead/db";
import { engineConstants } from "../constants.js";
import { textTerms } from "../fingerprint.js";

type ScoredSignal = Pick<Signal, "authorHeadline" | "companyName" | "kind">;

interface JudgedSignal {
  company: string | null;
  fit: number;
  intent: number;
}

const { describedNeedIntent, notBuyerMaxIntent, scoreWeights } = engineConstants;

export const EVENT_KINDS: ReadonlySet<SignalKind> = new Set<SignalKind>([
  SignalKind.engaging,
  SignalKind.funding,
  SignalKind.hiring,
]);

function isKnown(...names: readonly (string | null)[]): boolean {
  return names.some((name) => name !== null && textTerms(name).length > 0);
}

function countedIntent(
  { company, intent }: JudgedSignal,
  { authorHeadline, companyName, kind }: ScoredSignal,
): number {
  const isBuyingEvent =
    EVENT_KINDS.has(kind) &&
    intent > notBuyerMaxIntent &&
    isKnown(authorHeadline, companyName, company);

  return isBuyingEvent ? Math.max(intent, describedNeedIntent) : intent;
}

export function leadScore(judged: JudgedSignal, signal: ScoredSignal): number {
  const exact = countedIntent(judged, signal) * scoreWeights.intent + judged.fit * scoreWeights.fit;

  return Math.floor(Math.round(exact * 10) / 10);
}

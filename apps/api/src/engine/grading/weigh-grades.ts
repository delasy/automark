import {
  LeadStatus,
  type LeadWithContext,
  repositories,
  type Signal,
  type SignalGradeWithSignal,
} from "@huglead/db";
import { factsOf, factsOfAuthors } from "./known-facts.js";
import { type JudgedSignal, leadScore } from "./lead-score.js";
import { fitLossFor, type RejectionLessons } from "./rejection-lessons.js";

export const LIKE_REJECTED = "like_rejected";

interface Weighing {
  fitLoss: number;
  gradedAt: Date;
}

interface WeighedGrade {
  filterReason: string | null;
  score: number;
}

export function weighedGrade(
  judged: JudgedSignal,
  signal: Signal,
  { fitLoss, gradedAt }: Weighing,
): WeighedGrade {
  const unweighed = leadScore(judged, signal, gradedAt);
  const score = leadScore({ ...judged, fit: Math.max(judged.fit - fitLoss, 0) }, signal, gradedAt);

  return { filterReason: score < unweighed ? LIKE_REJECTED : null, score };
}

export async function fitLossesOf(
  signals: readonly Signal[],
  learned: RejectionLessons,
): Promise<Map<string, number>> {
  if (learned.lessons.length === 0) {
    return new Map();
  }

  const facts = await factsOfAuthors(signals);
  return new Map([...facts].map(([id, known]) => [id, fitLossFor(known, learned)]));
}

export async function weighAgain(
  { fit, gradedAt, id, intent, score: earlier, signal }: SignalGradeWithSignal,
  fitLoss: number,
): Promise<number | null> {
  if (fit === null || gradedAt === null || intent === null) {
    return earlier;
  }

  const weighed = weighedGrade({ company: null, fit, intent }, signal, { fitLoss, gradedAt });

  if (weighed.score !== earlier) {
    await repositories.signalGrade.reweigh(id, weighed);
  }

  return weighed.score;
}

export async function weighLead(lead: LeadWithContext, learned: RejectionLessons): Promise<void> {
  const [grades, facts] = await Promise.all([
    repositories.signalGrade.listByLeadIds([lead.id]),
    factsOf([lead]),
  ]);
  const fitLoss = Math.max(0, ...Array.from(facts.values(), (known) => fitLossFor(known, learned)));
  const weighed = await Promise.all(grades.map((grade) => weighAgain(grade, fitLoss)));
  const scores = weighed.filter((score) => score !== null);
  const topScore = Math.max(...scores);

  if (scores.length > 0 && topScore !== lead.topScore) {
    await repositories.lead.updateIfStatus(lead.id, Object.values(LeadStatus), { topScore });
  }
}

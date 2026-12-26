import {
  type LeadWithContext,
  type Product,
  repositories,
  type SignalGradeResult,
  type SignalGradeWithSignal,
} from "@huglead/db";
import { engineConstants } from "../constants.js";
import { createLeads } from "../grading/create-leads.js";
import { type FilterProfile, findFilterReason } from "../grading/free-filters.js";
import { type GradeExample, gradeSignals, type ModelGrade } from "../grading/grader.js";
import { companyLookup, nameCompany } from "../grading/name-company.js";
import { ownPeopleOf } from "../grading/own-people.js";
import {
  type DecidedLeads,
  decidedLeadsOf,
  founderNotes,
  learnFrom,
  type RejectionLessons,
} from "../grading/rejection-lessons.js";
import { fitLossesOf, weighedGrade } from "../grading/weigh-grades.js";
import type { EngineMessageOf } from "../messages.js";
import { isMissingKey, reportMissingKey } from "../missing-key.js";
import { oldestPostedAt } from "../signals.js";
import { usageRecorder } from "../usage.js";

interface FilteredBatch {
  filtered: SignalGradeWithSignal[];
  passed: SignalGradeWithSignal[];
}

interface GradeUpdate {
  grade: SignalGradeWithSignal;
  result: SignalGradeResult;
}

interface GradingContext {
  decided: DecidedLeads;
  learned: RejectionLessons;
  now: Date;
  product: Product & FilterProfile;
}

const { gradeExamplesPerOutcome } = engineConstants;

function toExample({ topSignal }: LeadWithContext): GradeExample[] {
  return topSignal === null ? [] : [{ headline: topSignal.authorHeadline, text: topSignal.text }];
}

async function storeGrades(updates: readonly GradeUpdate[]): Promise<SignalGradeWithSignal[]> {
  const stored = await Promise.all(
    updates.map(async ({ grade, result }) =>
      (await repositories.signalGrade.complete(grade.id, result)) ? [grade] : [],
    ),
  );

  return stored.flat();
}

async function applyFreeFilters(
  product: FilterProfile,
  pending: readonly SignalGradeWithSignal[],
  now: Date,
): Promise<FilteredBatch> {
  const postedAfter = oldestPostedAt(now);
  const checked = pending.map((grade) => ({
    filterReason: findFilterReason(grade.signal, product, postedAfter),
    grade,
  }));

  return {
    filtered: await storeGrades(
      checked.flatMap(({ filterReason, grade }) =>
        filterReason === null ? [] : [{ grade, result: { filterReason, gradedAt: now } }],
      ),
    ),
    passed: checked.flatMap(({ filterReason, grade }) => (filterReason === null ? [grade] : [])),
  };
}

async function askGrader(
  { decided, learned, now, product }: GradingContext,
  grades: readonly SignalGradeWithSignal[],
): Promise<ReadonlyMap<string, ModelGrade>> {
  if (grades.length === 0) {
    return new Map();
  }

  return gradeSignals(
    {
      accepted: decided.accepted.slice(0, gradeExamplesPerOutcome).flatMap(toExample),
      now,
      product,
      rejected: founderNotes(decided.rejected.slice(0, gradeExamplesPerOutcome)),
      signals: grades.map(({ signal }) => signal),
      turnedDownFor: learned.turnedDownFor,
    },
    {
      model: engineConstants.graderModel,
      recordUsage: usageRecorder({ productId: product.id }),
    },
  );
}

async function toUpdates(
  { learned, now, product }: GradingContext,
  grades: readonly SignalGradeWithSignal[],
  answers: ReadonlyMap<string, ModelGrade>,
): Promise<GradeUpdate[]> {
  const findDomain = companyLookup(product.id);
  const fitLosses = await fitLossesOf(
    grades.map(({ signal }) => signal),
    learned,
  );
  const updates = await Promise.all(
    grades.map(async (grade) => {
      const answer = answers.get(grade.signalId);

      if (answer === undefined) {
        return [];
      }

      const { company, ...scored } = answer;
      const isLead = scored.score >= engineConstants.leadScoreThreshold;
      const signal = await nameCompany(grade.signal, isLead ? company : null, findDomain);
      const filterReason = findFilterReason(signal, product, oldestPostedAt(now), scored.kind);
      const fitLoss = fitLosses.get(grade.signalId) ?? 0;
      const weighed = {
        ...scored,
        ...weighedGrade(answer, grade.signal, { fitLoss, gradedAt: now }),
      };

      return [
        {
          grade,
          result: { ...(filterReason === null ? weighed : { filterReason }), gradedAt: now },
        },
      ];
    }),
  );

  return updates.flat();
}

async function countGrades(
  productId: string,
  grades: readonly SignalGradeWithSignal[],
  now: Date,
): Promise<void> {
  const byQuery = Map.groupBy(grades, ({ queryId }) => queryId);

  await Promise.all(
    [...byQuery].map(async ([queryId, { length: graded }]) => {
      if (queryId !== null) {
        await repositories.productQuery.recordGrades({ graded, leads: 0, now, productId, queryId });
      }
    }),
  );
}

export async function gradeSignalsJob({
  productId,
  signalIds,
}: EngineMessageOf<"signals.grade">): Promise<void> {
  const now = new Date();
  const found = await repositories.product.findById(productId);

  if (found === null || found.status === "paused") {
    return;
  }

  const product = { ...found, ownPeople: await ownPeopleOf(found) };

  const pending = await repositories.signalGrade.listUngraded(productId, signalIds);
  const { filtered, passed } = await applyFreeFilters(product, pending, now);
  const decided = await decidedLeadsOf(productId);
  const learned = await learnFrom(product, decided);
  const context = { decided, learned, now, product };
  const [answer] = await Promise.allSettled([askGrader(context, passed)]);
  const answers = answer.status === "fulfilled" ? answer.value : new Map<string, ModelGrade>();
  const graded = await storeGrades(await toUpdates(context, passed, answers));
  const unanswered = passed.filter(({ signalId }) => !answers.has(signalId));

  await repositories.signalGrade.release(unanswered.map(({ id }) => id));
  await countGrades(productId, [...filtered, ...graded], now);
  await createLeads({ now, productId, signalIds });

  if (answer.status === "rejected") {
    if (!isMissingKey(answer.reason)) {
      throw answer.reason;
    }

    await reportMissingKey("OPENROUTER_API_KEY");
    return;
  }

  if (unanswered.length > 0) {
    throw new Error(
      `The grader answered for ${String(answers.size)} of ${String(passed.length)} signals`,
    );
  }
}

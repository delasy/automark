import {
  LeadStatus,
  type LeadWithContext,
  type Product,
  repositories,
  type SignalGradeResult,
  type SignalGradeWithSignal,
} from "@huglead/db";
import { engineConstants } from "../constants.js";
import { createLeads } from "../grading/create-leads.js";
import { findFilterReason } from "../grading/free-filters.js";
import { gradeSignals, type ModelGrade, type RejectedExample } from "../grading/grader.js";
import { companyLookup, nameCompany } from "../grading/name-company.js";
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

const ACCEPTED_STATUSES = [
  LeadStatus.contacted,
  LeadStatus.replied,
  LeadStatus.meeting,
  LeadStatus.won,
];

function toExample({ rejectionReason, topSignal }: LeadWithContext): RejectedExample[] {
  return topSignal === null
    ? []
    : [{ headline: topSignal.authorHeadline, reason: rejectionReason, text: topSignal.text }];
}

async function listExamples(
  productId: string,
  statuses: readonly LeadStatus[],
): Promise<RejectedExample[]> {
  const leads = await repositories.lead.listRecentByStatus({
    limit: engineConstants.gradeExamplesPerOutcome,
    productId,
    statuses,
  });

  return leads.flatMap(toExample);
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
  product: Product,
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
  product: Product,
  grades: readonly SignalGradeWithSignal[],
  now: Date,
): Promise<ReadonlyMap<string, ModelGrade>> {
  if (grades.length === 0) {
    return new Map();
  }

  const [accepted, rejected] = await Promise.all([
    listExamples(product.id, ACCEPTED_STATUSES),
    listExamples(product.id, [LeadStatus.rejected]),
  ]);

  return gradeSignals(
    { accepted, now, product, rejected, signals: grades.map(({ signal }) => signal) },
    {
      model: engineConstants.graderModel,
      recordUsage: usageRecorder({ productId: product.id }),
    },
  );
}

async function toUpdates(
  product: Product,
  grades: readonly SignalGradeWithSignal[],
  answers: ReadonlyMap<string, ModelGrade>,
  now: Date,
): Promise<GradeUpdate[]> {
  const findDomain = companyLookup(product.id);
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

      return [
        {
          grade,
          result: { ...(filterReason === null ? scored : { filterReason }), gradedAt: now },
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
  const product = await repositories.product.findById(productId);

  if (product === null || product.status === "paused") {
    return;
  }

  const pending = await repositories.signalGrade.listUngraded(productId, signalIds);
  const { filtered, passed } = await applyFreeFilters(product, pending, now);
  const [answer] = await Promise.allSettled([askGrader(product, passed, now)]);
  const answers = answer.status === "fulfilled" ? answer.value : new Map<string, ModelGrade>();
  const graded = await storeGrades(await toUpdates(product, passed, answers, now));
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

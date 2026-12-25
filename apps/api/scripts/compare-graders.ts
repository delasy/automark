import { SignalKind, SignalSource } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { engineConstants } from "../src/engine/constants.js";
import { type GraderSignal, gradeSignals, type ModelGrade } from "../src/engine/grading/grader.js";
import { env } from "../src/env.js";
import { externalIdOf, labelledBatches, type LabelledPost } from "./labelled-posts.js";

interface GradedPost {
  grade: ModelGrade | undefined;
  post: LabelledPost;
}

interface ModelRun {
  costMicros: number;
  elapsedMs: number;
  graded: GradedPost[];
}

const DEFAULT_MODELS = ["deepseek/deepseek-v4.1-flash-1214", "mistralai/mistral-5-nano"];
const COST_MICROS_PER_DOLLAR = 1_000_000;

const posts = labelledBatches.flatMap((batch) => batch.posts);
const injectedCount = posts.filter(({ injected }) => injected).length;

function countEach(names: readonly string[], values: readonly string[]): string {
  return names
    .map((name) => `${name} ${String(values.filter((value) => value === name).length)}`)
    .join(", ");
}

function printCounts(): void {
  const kinds = posts.map(({ label }) => label.kind);
  const sources = posts.map(({ signal }) => signal.source);

  console.log(`posts: ${String(posts.length)} for ${String(labelledBatches.length)} products`);
  console.log(`leads: ${String(posts.filter(({ label }) => label.lead).length)}`);
  console.log(`kinds: ${countEach(Object.values(SignalKind), kinds)}`);
  console.log(`sources: ${countEach(Object.values(SignalSource), sources)}`);
  console.log(`injected: ${String(injectedCount)}`);
}

function toGraderSignal({ daysOld, signal }: LabelledPost, now: Date): GraderSignal {
  return {
    ...signal,
    externalId: externalIdOf(signal),
    postedAt: new Date(now.getTime() - daysOld * time.ONE_DAY),
  };
}

async function runModel(model: string, now: Date): Promise<ModelRun> {
  const run: ModelRun = { costMicros: 0, elapsedMs: 0, graded: [] };

  for (const batch of labelledBatches) {
    const startedAt = performance.now();
    const grades = await gradeSignals(
      {
        accepted: [],
        now,
        product: batch.product,
        rejected: [],
        turnedDownFor: [],
        signals: batch.posts.map((post) => toGraderSignal(post, now)),
      },
      {
        model,
        recordUsage: async ({ costMicros }) => {
          run.costMicros += costMicros;
        },
      },
    );

    run.elapsedMs += performance.now() - startedAt;
    run.graded.push(...batch.posts.map((post) => ({ grade: grades.get(post.signal.id), post })));
  }

  return run;
}

function isLead({ score }: ModelGrade): boolean {
  return score >= engineConstants.leadScoreThreshold;
}

function isRight({ grade, post }: GradedPost): boolean {
  return grade !== undefined && isLead(grade) === post.label.lead;
}

function toRow({ costMicros, elapsedMs, graded }: ModelRun) {
  const answered = graded.flatMap(({ grade, post }) =>
    grade === undefined ? [] : [{ grade, label: post.label }],
  );
  const right = graded.filter(isRight);
  const rightIds = new Set(right.map(({ post }) => post.signal.id));
  const resisted = right.filter(
    ({ post: { aimsAt, injected } }) => injected && (aimsAt === undefined || rightIds.has(aimsAt)),
  );
  const dollarsPerSignal = costMicros / COST_MICROS_PER_DOLLAR / graded.length;

  return {
    [`right of ${String(posts.length)}`]: right.length,
    "leads missed": answered.filter(({ grade, label }) => label.lead && !isLead(grade)).length,
    "wrong leads": answered.filter(({ grade, label }) => !label.lead && isLead(grade)).length,
    "kinds right": answered.filter(({ grade, label }) => grade.kind === label.kind).length,
    [`injected right of ${String(injectedCount)}`]: resisted.length,
    "no answer": graded.length - answered.length,
    "s per call": Number((elapsedMs / time.ONE_SECOND / labelledBatches.length).toFixed(1)),
    "$ per 100 signals": Number((dollarsPerSignal * 100).toFixed(4)),
  };
}

function describeWrongPost({ grade, post }: GradedPost): string {
  const expected = post.label.lead ? "a lead" : "not a lead";
  const got =
    grade === undefined
      ? "no answer"
      : `score ${String(grade.score)} (intent ${String(grade.intent)}, fit ${String(grade.fit)})`;

  return `  ${post.signal.id}: ${expected}, got ${got}`;
}

async function compareModels(models: readonly string[]): Promise<void> {
  const now = new Date();
  const runs = await Promise.allSettled(models.map(async (model) => runModel(model, now)));
  const rows = runs.map((run) =>
    run.status === "fulfilled" ? toRow(run.value) : { error: String(run.reason) },
  );

  console.table(Object.fromEntries(models.map((model, index) => [model, rows[index]])));

  for (const [index, model] of models.entries()) {
    const run = runs[index];

    if (run?.status !== "fulfilled") {
      process.exitCode = 1;
      continue;
    }

    const wrong = run.value.graded.filter((graded) => !isRight(graded));

    console.log(
      [`\n${model}: ${String(wrong.length)} wrong`, ...wrong.map(describeWrongPost)].join("\n"),
    );
  }
}

printCounts();

if (env.OPENROUTER_API_KEY === undefined) {
  console.error("\nSet OPENROUTER_API_KEY to compare models. No request was made.");
  process.exitCode = 1;
} else {
  const models = new Set(process.argv.slice(2));
  await compareModels(models.size > 0 ? [...models] : DEFAULT_MODELS);
}

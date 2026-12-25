import type { UnfinishedJob } from "./handlers.js";
import type { EngineMessage } from "./messages.js";

export interface JobRun {
  attempt: number;
  job: EngineMessage;
  startedAt: number;
}

export type JobOutcome = UnfinishedJob | "done" | "dropped" | "failed" | "refused";

const ID_FIELDS: ReadonlySet<string> = new Set([
  "leadId",
  "organizationId",
  "productId",
  "queryId",
]);
const MAX_ERROR_LENGTH = 300;

export function jobIds(job: EngineMessage): Record<string, unknown> {
  return Object.fromEntries(Object.entries(job).filter(([name]) => ID_FIELDS.has(name)));
}

function firstLine(error: unknown): string {
  const [line = ""] = String(error).split("\n", 1);
  return line.slice(0, MAX_ERROR_LENGTH);
}

export function logJob(
  { attempt, job, startedAt }: JobRun,
  outcome: JobOutcome,
  error?: unknown,
): void {
  console.log(
    JSON.stringify({
      message: "job",
      type: job.type,
      ...jobIds(job),
      attempt,
      outcome,
      ms: Math.round(performance.now() - startedAt),
      ...(error === undefined ? {} : { error: firstLine(error) }),
    }),
  );
}

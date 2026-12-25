import { observeD1Queries } from "@huglead/db";
import { AsyncLocalStorage } from "node:async_hooks";

export type TimingStage = "d1" | "do" | "membership" | "ratelimit" | "session";

export type DurableObjectCallStage = Extract<TimingStage, "do" | "ratelimit">;

export interface StageTiming {
  count: number;
  ms: number;
}

export type RoundedStages = Partial<Record<TimingStage, StageTiming>>;

export interface StageLogFields {
  d1: StageTiming;
  do: StageTiming;
  stages: RoundedStages;
}

export interface RequestLineFields {
  paddleEventId?: string;
  paddleEventType?: string;
  organizationId?: string;
  refusal?: string;
  userId?: string;
}

const NO_CALLS: StageTiming = { count: 0, ms: 0 };

function roundMs(ms: number): number {
  return Math.round(ms * 10) / 10;
}

function roundStage(timing: StageTiming): StageTiming {
  return { count: timing.count, ms: roundMs(timing.ms) };
}

export class RequestTiming {
  public readonly startedAt = performance.now();
  public readonly stages = new Map<TimingStage, StageTiming>();
  public readonly lineFields: RequestLineFields = {};

  public record(stage: TimingStage, ms: number): void {
    const entry = this.stages.get(stage);

    if (entry === undefined) {
      this.stages.set(stage, { count: 1, ms });
    } else {
      entry.count += 1;
      entry.ms += ms;
    }
  }

  public elapsedMs(): number {
    return performance.now() - this.startedAt;
  }

  public roundedStages(): RoundedStages {
    const stages: RoundedStages = {};

    for (const [stage, entry] of this.stages) {
      stages[stage] = roundStage(entry);
    }

    return stages;
  }

  public stageFields(): StageLogFields {
    const { d1 = NO_CALLS, do: objectCalls = NO_CALLS, ...stages } = this.roundedStages();

    return { d1, do: objectCalls, stages };
  }
}

const storage = new AsyncLocalStorage<RequestTiming>();

let observingD1Queries = false;

export function recordStage(stage: TimingStage, ms: number): void {
  storage.getStore()?.record(stage, ms);
}

function observeD1QueriesOnce(): void {
  if (!observingD1Queries) {
    observingD1Queries = true;
    observeD1Queries((durationMs) => recordStage("d1", durationMs));
  }
}

export function runWithRequestTiming<T>(timing: RequestTiming, run: () => T): T {
  observeD1QueriesOnce();
  return storage.run(timing, run);
}

export function addRequestLineFields(fields: RequestLineFields): void {
  const timing = storage.getStore();

  if (timing !== undefined) {
    Object.assign(timing.lineFields, fields);
  }
}

export async function timeStage<T>(stage: TimingStage, run: () => Promise<T>): Promise<T> {
  const timing = storage.getStore();

  if (timing === undefined) {
    return run();
  }

  const startedAt = performance.now();

  try {
    return await run();
  } finally {
    timing.record(stage, performance.now() - startedAt);
  }
}

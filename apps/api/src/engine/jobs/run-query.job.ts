import { repositories, type SignalQuery } from "@huglead/db";
import { reportMessage } from "../../lib/error-reporting.js";
import { engineConstants } from "../constants.js";
import { enqueue } from "../enqueue.js";
import type { EngineMessageOf } from "../messages.js";
import { adjustPace } from "../pace.js";
import { reportFailure } from "../report-failure.js";
import { storeSignals } from "../signals.js";
import type { PollResult, SignalSourceModule } from "../sources/adapter.js";
import { signalSources, type SignalSources } from "../sources/registry.js";
import { usageRecorder } from "../usage.js";

type FetchSignals = (
  query: SignalQuery,
  module: SignalSourceModule,
  startedAt: Date,
) => Promise<PollResult | null>;

async function findActiveQuery(queryId: string): Promise<SignalQuery | null> {
  const query = await repositories.signalQuery.findById(queryId);
  return query?.status === "active" ? query : null;
}

function pollSince({ lastRunAt, source }: SignalQuery, startedAt: Date): Date {
  const firstLookBack = startedAt.getTime() - engineConstants.firstLookBackMs[source];

  return new Date(
    lastRunAt === null
      ? firstLookBack
      : Math.max(firstLookBack, lastRunAt.getTime() - engineConstants.pollOverlapMs),
  );
}

async function runQuery(
  queryId: string,
  sources: SignalSources,
  fetchSignals: FetchSignals,
): Promise<void> {
  const startedAt = new Date();
  const query = await findActiveQuery(queryId);
  const module = query === null ? null : await sources.load(query.source);

  if (query === null || module === null) {
    return;
  }

  try {
    const result = await fetchSignals(query, module, startedAt);

    if (result === null) {
      return;
    }

    await usageRecorder({ queryId })(result.usage);
    const newSignals = await storeSignals(query, result.signals, startedAt);
    const completed = await repositories.signalQuery.completeRun(queryId, {
      cursor: result.cursor,
      isPartial: result.isPartial,
      newSignals,
      startedAt,
    });
    await reportFailure("engine_pace", () => adjustPace(completed));

    if (result.collectNext !== undefined) {
      const { delaySeconds, externalRunId } = result.collectNext;
      await enqueue({ type: "query.collect", queryId, externalRunId }, { delaySeconds });
    }
  } catch (err) {
    await repositories.signalQuery.recordFailure(queryId);
    throw err;
  }
}

async function startMonitor(
  query: SignalQuery,
  { lifecycle }: SignalSourceModule,
): Promise<SignalQuery | null> {
  if (lifecycle === undefined || query.externalMonitorId !== null) {
    return query;
  }

  await lifecycle.start(query);
  return findActiveQuery(query.id);
}

export async function pollQueryJob(
  { queryId }: EngineMessageOf<"query.poll">,
  sources: SignalSources = signalSources,
): Promise<void> {
  await runQuery(queryId, sources, async (query, module, startedAt) => {
    const started = await startMonitor(query, module);
    return started === null ? null : module.adapter.poll(started, pollSince(started, startedAt));
  });
}

export async function collectQueryJob(
  { externalRunId, queryId }: EngineMessageOf<"query.collect">,
  sources: SignalSources = signalSources,
): Promise<void> {
  await runQuery(queryId, sources, async (query, { adapter }) => {
    if (adapter.collect === undefined) {
      reportMessage("Engine collect dropped: its source has no collect", "warning", {
        extra: { source: query.source, queryId },
      });
      return null;
    }

    return adapter.collect(query, externalRunId);
  });
}

import { repositories, type SignalQuery } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { claimOnce } from "../lib/claims.js";
import { reportError, reportMessage } from "../lib/error-reporting.js";
import { chunksOf } from "./chunks.js";
import { engineConstants } from "./constants.js";
import { enqueueAll, MAX_MESSAGES_PER_BATCH } from "./enqueue.js";
import { searchingPreviewEndsAfter } from "./preview/constants.js";
import { reportFailure } from "./report-failure.js";
import { signalSources, type SignalSources, type SourceSecrets } from "./sources/registry.js";
import { isSpendAlarmOn } from "./spend-alarm.js";

interface RunClaim {
  id: string;
  from: Date;
  to: Date;
}

async function claimRuns(
  queries: readonly SignalQuery[],
  now: Date,
  intervalFactor: number,
): Promise<RunClaim[]> {
  const claims: RunClaim[] = [];

  await Promise.all(
    queries.map(({ id, intervalMinutes, nextRunAt: from }) =>
      reportFailure("engine_claim", async () => {
        const to = new Date(now.getTime() + intervalMinutes * intervalFactor * time.ONE_MINUTE);

        if (await repositories.signalQuery.moveNextRun(id, from, to)) {
          claims.push({ id, from, to });
        }
      }),
    ),
  );

  return claims;
}

async function giveBack(claims: readonly RunClaim[]): Promise<void> {
  await Promise.all(
    claims.map(({ id, from, to }) =>
      reportFailure("engine_claim_return", async () => {
        await repositories.signalQuery.moveNextRun(id, to, from);
      }),
    ),
  );
}

export async function dispatchQueries(
  queries: readonly SignalQuery[],
  now: Date,
  intervalFactor = 1,
): Promise<number> {
  let sent = 0;

  for (const group of chunksOf(queries, MAX_MESSAGES_PER_BATCH)) {
    const claims = await claimRuns(group, now, intervalFactor);

    try {
      await enqueueAll(claims.map(({ id }) => ({ type: "query.poll", queryId: id })));
      sent += claims.length;
    } catch (err) {
      reportError(err, { extra: { phase: "engine_dispatch", queries: claims.length } });
      await giveBack(claims);
    }
  }

  return sent;
}

async function reportSourceOff({ source, missing }: SourceSecrets): Promise<void> {
  if (await claimOnce(`engine:source-off:${source}`, time.ONE_DAY)) {
    reportMessage("Signal source is off: a secret is missing", "warning", {
      extra: { source, missing },
    });
  }
}

async function stopMonitor(query: SignalQuery, sources: SignalSources): Promise<void> {
  const { externalMonitorId, id, source } = query;
  const lifecycle = (await sources.load(source))?.lifecycle;

  if (externalMonitorId === null || lifecycle === undefined) {
    return;
  }

  await lifecycle.stop(query);
  await repositories.signalQuery.clearExternalMonitorId(id, externalMonitorId);
}

async function stopMonitors(sources: SignalSources): Promise<void> {
  const queries = await repositories.signalQuery.listStoppedWithMonitor(
    engineConstants.monitorStopsPerTick,
    sources.enabled(),
  );

  await repositories.signalQuery.postponeMonitorStops(queries.map(({ id }) => id));
  await Promise.all(
    queries.map((query) =>
      reportFailure("engine_monitor_stop", async () => stopMonitor(query, sources)),
    ),
  );
}

export async function checkMonitors(sources: SignalSources = signalSources): Promise<void> {
  const web = await sources.load("web");
  await web?.lifecycle?.check?.();
}

export async function dispatchDueQueries(
  now: Date = new Date(),
  sources: SignalSources = signalSources,
): Promise<void> {
  await repositories.signalQuery.syncStatuses({
    now,
    previewEndsAfter: searchingPreviewEndsAfter(now),
  });
  await Promise.all(
    sources
      .off()
      .map((sourceOff) => reportFailure("engine_source_off", () => reportSourceOff(sourceOff))),
  );
  await reportFailure("engine_monitor_stop", () => stopMonitors(sources));

  const intervalFactor = (await isSpendAlarmOn(now)) ? engineConstants.alarmIntervalFactor : 1;
  const due = await repositories.signalQuery.listDue({
    now,
    sources: sources.enabled(),
    limit: engineConstants.dueQueriesPerTick,
  });
  await dispatchQueries(due, now, intervalFactor);
}

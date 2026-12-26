import { repositories } from "@huglead/db";
import * as z from "zod";
import { env } from "../../env.js";
import { reportMessage } from "../../lib/error-reporting.js";
import { reportFailure } from "../report-failure.js";
import { usageRecorder } from "../usage.js";
import { type ContextDevClient, contextDevClient } from "../vendors/context-dev.js";
import {
  deleteMonitor,
  isNotFound,
  LIST,
  monitorPath,
  MonitorSchema,
  taggedQueryId,
} from "./web-monitor.js";

const READ = "monitor_read";
const RESUME = "monitor_resume";
const PHASE = "engine_monitor_check";
const PAGE_SIZE = "100";

const WebhookFailureSchema = z.object({
  consecutive_failures: z.int(),
  last_message: z.string(),
  last_status: z.string(),
});
const ListedMonitorSchema = MonitorSchema.extend({
  status: z.string(),
  tags: z.array(z.string()).default([]),
  webhook: z.object({ url: z.string() }).nullish(),
  webhook_failure: WebhookFailureSchema.nullish(),
});
const MonitorPageSchema = z.object({
  data: z.array(ListedMonitorSchema),
  next_cursor: z.string().nullable(),
});

type ListedMonitor = z.infer<typeof ListedMonitorSchema>;
type WebhookFailure = z.infer<typeof WebhookFailureSchema>;
type MonitorPage = z.infer<typeof MonitorPageSchema>;

interface MonitorCheck {
  client: ContextDevClient;
  listed: ReadonlySet<string>;
  savedIds: ReadonlyMap<string, string | null>;
}

async function listAll(client: ContextDevClient): Promise<ListedMonitor[]> {
  const monitors: ListedMonitor[] = [];
  const params = new URLSearchParams({ limit: PAGE_SIZE });
  let cursor: string | null;

  do {
    const page: MonitorPage = await client.request({
      operation: LIST,
      method: "GET",
      path: `/monitors?${params.toString()}`,
      schema: MonitorPageSchema,
    });
    monitors.push(...page.data);
    cursor = page.next_cursor;

    if (cursor !== null) {
      params.set("cursor", cursor);
    }
  } while (cursor !== null);

  return monitors;
}

function ownQueryId({ tags, webhook }: ListedMonitor): string | null {
  const isOurs = webhook?.url.startsWith(`${new URL(env.BASE_URL).origin}/`) ?? false;
  return isOurs ? taggedQueryId(tags) : null;
}

function failureReason({ last_message: message, last_status: status }: WebhookFailure): string {
  const [, code] = /\bHTTP (\d{3})\b/.exec(message) ?? [];
  return code === undefined ? status : `${status} ${code}`;
}

function reportFailedDeliveries(
  monitors: readonly ListedMonitor[],
  savedIds: MonitorCheck["savedIds"],
): void {
  const failures = monitors.flatMap((monitor) => {
    const { id, webhook_failure: failure } = monitor;
    const queryId = ownQueryId(monitor);
    const isWatching = queryId !== null && savedIds.get(queryId) === id;

    return isWatching && failure ? [failure] : [];
  });

  if (failures.length > 0) {
    reportMessage("Web monitors cannot deliver their results to our webhook", "warning", {
      extra: {
        failing: failures.length,
        mostInARow: Math.max(...failures.map((failure) => failure.consecutive_failures)),
        provider: "context_dev",
        reasons: [...new Set(failures.map(failureReason))].toSorted(),
      },
    });
  }
}

async function resumeMonitor(client: ContextDevClient, monitorId: string): Promise<void> {
  await client.request({
    operation: RESUME,
    method: "PATCH",
    path: monitorPath(monitorId),
    body: { status: "active" },
    schema: MonitorSchema,
  });
}

async function repairListed(
  { client, listed, savedIds }: MonitorCheck,
  monitor: ListedMonitor,
): Promise<boolean> {
  const { id, status } = monitor;
  const queryId = ownQueryId(monitor);

  if (queryId === null) {
    return false;
  }

  const savedId = savedIds.get(queryId);

  if (savedId === undefined) {
    await deleteMonitor(client, id);
    await repositories.signalQuery.clearExternalMonitorId(queryId, id);
    return false;
  }

  if (savedId === id && status === "paused") {
    await resumeMonitor(client, id);
    return true;
  }

  if (savedId !== id && savedId !== null && listed.has(savedId)) {
    await deleteMonitor(client, id);
  }

  return false;
}

async function clearIfGone(
  { client, listed }: MonitorCheck,
  queryId: string,
  savedId: string | null,
): Promise<void> {
  if (savedId === null || listed.has(savedId)) {
    return;
  }

  try {
    await client.request({
      operation: READ,
      method: "GET",
      path: monitorPath(savedId),
      schema: MonitorSchema,
    });
  } catch (err) {
    if (!isNotFound(err)) {
      throw err;
    }

    await repositories.signalQuery.clearExternalMonitorId(queryId, savedId);
  }
}

export async function checkMonitors(): Promise<void> {
  const client = contextDevClient(usageRecorder({}));
  const monitors = await listAll(client);
  const queries = await repositories.signalQuery.listActiveBySource("web");
  const savedIds = new Map(queries.map(({ externalMonitorId, id }) => [id, externalMonitorId]));
  const check = { client, listed: new Set(monitors.map(({ id }) => id)), savedIds };
  let resumed = 0;

  reportFailedDeliveries(monitors, savedIds);

  await Promise.all([
    ...monitors.map((monitor) =>
      reportFailure(PHASE, async () => {
        if (await repairListed(check, monitor)) {
          resumed += 1;
        }
      }),
    ),
    ...Array.from(savedIds, ([queryId, savedId]) =>
      reportFailure(PHASE, () => clearIfGone(check, queryId, savedId)),
    ),
  ]);

  if (resumed > 0) {
    reportMessage("Web monitors were paused by the vendor and have been resumed", "warning", {
      extra: { provider: "context_dev", resumed },
    });
  }
}

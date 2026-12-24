import { repositories, type SignalQuery } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import * as z from "zod";
import { claimOnce } from "../../lib/claims.js";
import { reportMessage } from "../../lib/error-reporting.js";
import { collectUsage, usageRecorder } from "../usage.js";
import { VendorError } from "../vendor-error.js";
import { contextDevWebhookUrl } from "../vendors/context-dev-webhook.js";
import {
  type ContextDevClient,
  contextDevClient,
  COST_MICROS_PER_CREDIT,
} from "../vendors/context-dev.js";
import type { PollResult } from "./adapter.js";
import { contextDevPhrase } from "./context-dev-phrase.js";
import { EXCLUDED_DOMAINS, toSignal, VendorDateSchema, type WebPage } from "./web-page.js";

const CREATE = "monitor_create";
const DELETE = "monitor_delete";
export const LIST = "monitor_list";
const RUN = "monitor_run";
const LIMIT_EXCEEDED = "MONITOR_LIMIT_EXCEEDED";
const QUERY_TAG_PREFIX = "query-";

export const MonitorSchema = z.object({ id: z.string().min(1) });
const MonitorListSchema = z.object({ data: z.array(MonitorSchema) });
const DeletedSchema = z.object({ deleted: z.literal(true) });

const RunSchema = z.object({
  change_id: z.string().nullish(),
  credits_charged: z.int().nonnegative(),
});

const ChangeSchema = z.object({
  detected_at: VendorDateSchema,
  evidence: z.array(z.object({ url: z.string().optional(), after: z.string() })).default([]),
});

const MonitorResultsSchema = z.object({
  baseline: z
    .object({
      results: z.array(z.object({ url: z.string(), published_at: VendorDateSchema.nullable() })),
    })
    .nullish(),
});

export function monitorPath(monitorId: string): `/${string}` {
  return `/monitors/${encodeURIComponent(monitorId)}`;
}

function queryTag(queryId: string): string {
  return `${QUERY_TAG_PREFIX}${queryId}`;
}

export function taggedQueryId(tags: readonly string[]): string | null {
  const tag = tags.find((value) => value.startsWith(QUERY_TAG_PREFIX));
  return tag === undefined ? null : tag.slice(QUERY_TAG_PREFIX.length);
}

export function isNotFound(err: unknown): boolean {
  return err instanceof VendorError && err.status === httpStatus.NOT_FOUND;
}

async function listMonitors(client: ContextDevClient, queryId: string): Promise<string[]> {
  const filter = new URLSearchParams({ tags: queryTag(queryId), target_type: "search" });
  const { data } = await client.request({
    operation: LIST,
    method: "GET",
    path: `/monitors?${filter.toString()}`,
    schema: MonitorListSchema,
  });

  return data.map(({ id }) => id);
}

export async function deleteMonitor(client: ContextDevClient, monitorId: string): Promise<void> {
  try {
    await client.request({
      operation: DELETE,
      method: "DELETE",
      path: monitorPath(monitorId),
      schema: DeletedSchema,
    });
  } catch (err) {
    if (!isNotFound(err)) {
      throw err;
    }
  }
}

async function changedPages(
  client: ContextDevClient,
  path: `/${string}`,
  changeId: string,
): Promise<WebPage[]> {
  const [change, { baseline }] = await Promise.all([
    client.request({
      operation: RUN,
      method: "GET",
      path: `/monitors/changes/${encodeURIComponent(changeId)}`,
      schema: ChangeSchema,
    }),
    client.request({ operation: RUN, method: "GET", path, schema: MonitorResultsSchema }),
  ]);
  const publishedAt = new Map(
    baseline?.results.map(({ published_at: date, url }) => [url, date] as const),
  );

  return change.evidence.flatMap(({ after: text, url }) =>
    url === undefined ? [] : [{ postedAt: publishedAt.get(url) ?? change.detected_at, text, url }],
  );
}

async function createMonitor(
  client: ContextDevClient,
  { id: queryId, intervalMinutes }: SignalQuery,
  unquoted: string,
  webhookUrl: string,
): Promise<string | null> {
  try {
    const { id } = await client.request({
      operation: CREATE,
      method: "POST",
      path: "/monitors",
      body: {
        name: `Query ${queryId}`,
        target: {
          type: "search",
          query: [unquoted, ...EXCLUDED_DOMAINS.map((domain) => `-site:${domain}`)].join(" "),
        },
        change_detection: { type: "exact" },
        schedule: { type: "interval", frequency: intervalMinutes, unit: "minutes" },
        webhook: { url: webhookUrl, events: ["run.completed"], retry: {} },
        tags: [queryTag(queryId)],
      },
      schema: MonitorSchema,
    });

    return id;
  } catch (err) {
    if (!(err instanceof VendorError) || err.code !== LIMIT_EXCEEDED) {
      throw err;
    }

    if (await claimOnce("engine:monitor-limit:context_dev", time.ONE_DAY)) {
      reportMessage(
        "Web queries fall back to a daily search: the plan has no monitor left",
        "warning",
        { extra: { provider: "context_dev" } },
      );
    }

    return null;
  }
}

async function saveCreated(
  client: ContextDevClient,
  queryId: string,
  monitorId: string,
): Promise<void> {
  if (await repositories.signalQuery.setExternalMonitorId(queryId, monitorId)) {
    return;
  }

  const query = await repositories.signalQuery.findById(queryId);

  if (query?.externalMonitorId !== monitorId) {
    await deleteMonitor(client, monitorId);
  }
}

export async function startMonitor(query: SignalQuery): Promise<void> {
  const { id: queryId, spec } = query;
  const webhookUrl = contextDevWebhookUrl(queryId);

  if (webhookUrl === null) {
    return;
  }

  const { unquoted } = contextDevPhrase(spec, CREATE);
  const client = contextDevClient(usageRecorder({ queryId }));
  const [existing] = await listMonitors(client, queryId);

  if (existing !== undefined) {
    await repositories.signalQuery.setExternalMonitorId(queryId, existing);
    return;
  }

  const created = await createMonitor(client, query, unquoted, webhookUrl);

  if (created !== null) {
    await saveCreated(client, queryId, created);
  }
}

export async function stopMonitor({ externalMonitorId, id }: SignalQuery): Promise<void> {
  const client = contextDevClient(usageRecorder({ queryId: id }));

  const monitorIds = await listMonitors(client, id);
  const others = monitorIds.filter((monitorId) => monitorId !== externalMonitorId);

  await Promise.all(others.map((monitorId) => deleteMonitor(client, monitorId)));

  if (externalMonitorId !== null) {
    await deleteMonitor(client, externalMonitorId);
  }
}

export async function collectRun(
  { cursor, externalMonitorId, id: queryId, kind, spec }: SignalQuery,
  externalRunId: string,
): Promise<PollResult> {
  const usage = collectUsage("context_dev", RUN);

  if (cursor === externalRunId) {
    return { signals: [], cursor, usage: usage.total() };
  }

  if (externalMonitorId === null) {
    throw new VendorError(`context_dev ${RUN} needs a monitor, and query ${queryId} has none`, {
      provider: "context_dev",
      retryable: false,
      code: "missing_monitor",
    });
  }

  const { phrase } = contextDevPhrase(spec, RUN);
  const client = contextDevClient(usage.record);
  const path = monitorPath(externalMonitorId);
  const { change_id: changeId, credits_charged: credits } = await client.request({
    operation: RUN,
    method: "GET",
    path: `${path}/runs/${encodeURIComponent(externalRunId)}`,
    schema: RunSchema,
  });

  await usage.record({
    provider: "context_dev",
    operation: RUN,
    units: credits,
    costMicros: credits * COST_MICROS_PER_CREDIT,
  });

  const pages = changeId ? await changedPages(client, path, changeId) : [];

  return {
    signals: pages.map((page) => toSignal(page, kind, phrase)).filter((signal) => signal !== null),
    cursor: externalRunId,
    usage: usage.total(),
  };
}

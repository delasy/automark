import { httpStatus } from "@huglead/shared/constants";
import * as z from "zod";
import { answerFetch, routeFetch } from "./fetch-routes.js";

const MONITORS_URL = "https://api.context.dev/v1/monitors";

const CreatedMonitorSchema = z.looseObject({ webhook: z.looseObject({ url: z.string() }) });

type CreatedMonitor = z.infer<typeof CreatedMonitorSchema>;

interface MonitorHooks {
  beforeList?: () => Promise<void>;
  afterCreate?: (monitorId: string) => Promise<void>;
}

export interface MonitorService {
  created: CreatedMonitor[];
  left: Set<string>;
  requests: string[];
}

interface WebhookFailure {
  consecutive_failures: number;
  last_failed_at: string;
  last_message: string;
  last_status: "failed" | "rejected" | "skipped_unsafe_url";
}

interface ListedMonitorOptions {
  failure?: WebhookFailure | null;
  origin?: string | null;
  status?: string;
}

interface MonitorEvidence {
  url?: string;
  after: string;
}

interface MonitorResult {
  url: string;
  published_at: string | null;
}

interface MonitorRun {
  monitorId: string;
  runId: string;
  credits: number;
  detectedAt: Date;
  evidence?: MonitorEvidence[];
  results?: MonitorResult[];
}

function listUrl(queryId: string): string {
  return `${MONITORS_URL}?tags=query-${queryId}&target_type=search`;
}

export function vendorFailure(status: number, code: string): Response {
  return Response.json({ error_code: code, message: "Invented failure" }, { status });
}

export function serveMonitors(
  queryId: string,
  { afterCreate, beforeList }: MonitorHooks = {},
): MonitorService {
  const service: MonitorService = { created: [], left: new Set(), requests: [] };

  routeFetch(listUrl(queryId), async () => {
    service.requests.push("list");
    await beforeList?.();
    return Response.json({ data: Array.from(service.left, (id) => ({ id })), next_cursor: null });
  });
  routeFetch(MONITORS_URL, async (request) => {
    const id = `mon_${String(service.created.push(CreatedMonitorSchema.parse(await request.json())))}`;

    service.requests.push(`${request.method} ${id}`);
    serveMonitor(service, id);
    await afterCreate?.(id);
    return Response.json(
      { id, webhook: { secret: "invented-secret" } },
      { status: httpStatus.CREATED },
    );
  });

  return service;
}

export function serveMonitor(service: MonitorService, id: string): void {
  service.left.add(id);
  routeFetch(`${MONITORS_URL}/${id}`, async (request) => {
    const isDeletion = request.method === "DELETE";

    service.requests.push(`${request.method} ${id} ${await request.text()}`.trimEnd());

    if (!service.left.has(id)) {
      return vendorFailure(httpStatus.NOT_FOUND, "NOT_FOUND");
    }

    if (isDeletion) {
      service.left.delete(id);
    }

    return Response.json(isDeletion ? { id, deleted: true } : { id });
  });
}

export function listedMonitor(
  id: string,
  tag: string,
  {
    failure = null,
    origin = "https://api.huglead.com",
    status = "active",
  }: ListedMonitorOptions = {},
) {
  const webhook = origin === null ? null : { url: `${origin}/api/webhooks/invented` };
  return { id, status, tags: [tag], webhook, webhook_failure: failure };
}

type MonitorPage = ReturnType<typeof listedMonitor>[] | Response;

export function serveMonitorPages(...pages: MonitorPage[]): void {
  for (const [index, page] of pages.entries()) {
    const cursor = index === 0 ? "" : `&cursor=page-${String(index)}`;
    const nextCursor = index === pages.length - 1 ? null : `page-${String(index + 1)}`;

    answerFetch(`${MONITORS_URL}?limit=100${cursor}`, () =>
      page instanceof Response
        ? page.clone()
        : Response.json({ data: page, next_cursor: nextCursor }),
    );
  }
}

export function refuseNewMonitors(status: number, code: string): void {
  routeFetch(MONITORS_URL, async () => vendorFailure(status, code));
}

export function refuseList(queryId: string): void {
  routeFetch(listUrl(queryId), async () =>
    vendorFailure(httpStatus.SERVICE_UNAVAILABLE, "SEARCH_UNAVAILABLE"),
  );
}

export function refuseDeletion(monitorId: string): void {
  routeFetch(`${MONITORS_URL}/${monitorId}`, async () =>
    vendorFailure(httpStatus.SERVICE_UNAVAILABLE, "INTERNAL_ERROR"),
  );
}

export function serveRun({
  credits,
  detectedAt,
  evidence,
  monitorId,
  results,
  runId,
}: MonitorRun): string[] {
  const monitorUrl = `${MONITORS_URL}/${encodeURIComponent(monitorId)}`;
  const changeId = evidence === undefined ? null : `chg/${runId}`;
  const read: string[] = [];
  const answers = {
    [`${monitorUrl}/runs/${encodeURIComponent(runId)}`]: {
      id: runId,
      status: "completed",
      change_id: changeId,
      credits_charged: credits,
    },
    [`${MONITORS_URL}/changes/${encodeURIComponent(String(changeId))}`]: {
      id: changeId,
      detected_at: detectedAt.toISOString(),
      evidence: evidence?.map((entry) => ({ before: "", ...entry })),
    },
    [monitorUrl]: {
      id: monitorId,
      baseline: results === undefined ? null : { results, captured_at: detectedAt.toISOString() },
    },
  };

  for (const [url, answer] of Object.entries(answers)) {
    routeFetch(url, async (request) => {
      read.push(`${request.method} ${url.slice(MONITORS_URL.length)}`);
      return Response.json(answer);
    });
  }

  return read;
}

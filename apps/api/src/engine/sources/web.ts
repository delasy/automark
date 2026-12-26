import type { SignalKind, SignalQuery } from "@huglead/db";
import * as z from "zod";
import { usageRecorder } from "../usage.js";
import { contextDevClient } from "../vendors/context-dev.js";
import type { PollResult, SignalSourceModule } from "./adapter.js";
import { contextDevPhrase } from "./context-dev-phrase.js";
import { checkMonitors } from "./web-monitor-check.js";
import { collectRun, startMonitor, stopMonitor } from "./web-monitor.js";
import { EXCLUDED_DOMAINS, toSignal, VendorDateSchema } from "./web-page.js";

const OPERATION = "web_search";
const ALREADY_RECORDED = {
  provider: "context_dev",
  operation: OPERATION,
  units: 0,
  costMicros: 0,
} as const;
const MAX_RESULTS = 20;
const NEWS_KINDS: ReadonlySet<SignalKind> = new Set<SignalKind>(["funding", "launch"]);

const SearchAnswerSchema = z.object({
  results: z.array(
    z.object({
      url: z.string(),
      title: z.string(),
      description: z.string(),
      published_at: VendorDateSchema.nullable(),
    }),
  ),
});

function searchIndex(kind: SignalKind, since: Date) {
  const date = { from: since.toISOString().slice(0, 10) };

  return NEWS_KINDS.has(kind)
    ? { id: "news", date }
    : { id: "web", date, excludeDomains: EXCLUDED_DOMAINS };
}

async function poll(
  { cursor, id: queryId, kind, spec }: SignalQuery,
  since: Date,
): Promise<PollResult> {
  const { phrase, unquoted } = contextDevPhrase(spec, OPERATION);
  const { results } = await contextDevClient(usageRecorder({ queryId })).request({
    operation: OPERATION,
    method: "POST",
    path: "/search",
    body: { query: unquoted, index: searchIndex(kind, since), limit: MAX_RESULTS },
    schema: SearchAnswerSchema,
  });

  return {
    signals: results
      .map(({ description, published_at: postedAt, title, url }) =>
        postedAt === null
          ? null
          : toSignal({ postedAt, text: `${title}\n${description}`, url }, kind, phrase),
      )
      .filter((signal) => signal !== null),
    cursor,
    usage: ALREADY_RECORDED,
  };
}

export const webSource: SignalSourceModule = {
  adapter: { source: "web", poll, collect: collectRun },
  lifecycle: { start: startMonitor, stop: stopMonitor, check: checkMonitors },
};

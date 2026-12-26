import { prisma, type SignalQuery, type SignalSource } from "@huglead/db";
import assert from "node:assert/strict";
import { enqueue } from "../../src/engine/enqueue.js";
import { signalSources } from "../../src/engine/sources/registry.js";
import { type SubscribeInput, subscribeProduct } from "../../src/engine/subscriptions.js";
import { sentJobs } from "./cloudflare-workers.js";
import { captureConsoleLines, type LoggedLine, loggedLines } from "./console-lines.js";
import { outcomes } from "./engine-batch.js";
import { deliverQueryJobs, seedSubscriber } from "./engine-source.js";

export const RETRIED = { retryAfterSeconds: 30 };

export async function subscribeTo(
  source: SignalSource,
  spec: SubscribeInput["spec"],
): Promise<SignalQuery> {
  const product = await seedSubscriber("subscriber");
  const { query } = await subscribeProduct({ product, source, kind: "asking", spec });
  sentJobs.length = 0;

  return query;
}

export async function poll({ id }: SignalQuery) {
  outcomes.clear();
  await enqueue({ type: "query.poll", queryId: id });
  await deliverQueryJobs(signalSources);

  const [outcome] = outcomes.values();
  return outcome;
}

export async function loggedPoll(query: SignalQuery, message: string): Promise<LoggedLine[]> {
  const lines = await captureConsoleLines(async () => {
    assert.equal(await poll(query), "acknowledged");
  });

  return loggedLines(lines, message);
}

export async function pollTimes(count: number, query: SignalQuery) {
  const results = [];

  for (let index = 0; index < count; index += 1) {
    results.push(await poll(query));
  }

  return results;
}

export async function storedIds(): Promise<string[]> {
  const signals = await prisma.signal.findMany({ orderBy: { externalId: "asc" } });
  return signals.map(({ externalId }) => externalId);
}

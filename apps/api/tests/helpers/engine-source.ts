import { prisma, type SignalQuery, type SignalSource } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { vi } from "vitest";
import { consumeEngineBatch } from "../../src/engine/consumer.js";
import { collectQueryJob, pollQueryJob } from "../../src/engine/jobs/run-query.job.js";
import type { EngineMessage } from "../../src/engine/messages.js";
import type {
  NewSignal,
  PollResult,
  SignalSourceAdapter,
  SignalSourceLifecycle,
} from "../../src/engine/sources/adapter.js";
import { createSignalSources, type SignalSources } from "../../src/engine/sources/registry.js";
import type { SubscribeInput } from "../../src/engine/subscriptions.js";
import { sentJobs } from "./cloudflare-workers.js";
import { serveDurableObjects } from "./durable-objects.js";
import { batchOf, delivery, outcomes } from "./engine-batch.js";

export type Subscriber = SubscribeInput["product"];

const ORGANIZATION_SLUG_PREFIX = "engine-test-";

export function newSignal(externalId: string, data: Partial<NewSignal> = {}): NewSignal {
  return {
    externalId,
    kind: "asking",
    url: `https://forum.example/posts/${externalId}`,
    authorName: null,
    authorHandle: null,
    authorProfileUrl: null,
    authorHeadline: null,
    companyName: null,
    companyDomain: null,
    text: `Invented post ${externalId}`,
    parentUrl: null,
    postedAt: new Date(Date.now() - time.ONE_DAY),
    ...data,
  };
}

export function pollResult(signals: NewSignal[], cursor: string | null = null): PollResult {
  return {
    signals,
    cursor,
    usage: { provider: "context_dev", operation: "search", units: 1, costMicros: 2000 },
  };
}

interface MemorySourceOptions {
  collect?: SignalSourceAdapter["collect"];
  lifecycle?: SignalSourceLifecycle;
  source?: SignalSource;
}

export function memorySource({ collect, lifecycle, source = "reddit" }: MemorySourceOptions = {}) {
  const poll = vi.fn<SignalSourceAdapter["poll"]>(async ({ cursor }) => pollResult([], cursor));
  const adapter: SignalSourceAdapter = { source, poll, collect };

  return {
    poll,
    sources: createSignalSources({
      [source]: { secrets: [], load: async () => ({ adapter, lifecycle }) },
    }),
  };
}

export async function seedOrganization(name: string): Promise<string> {
  const key = randomUUID();
  const { id } = await prisma.organization.create({
    data: {
      name,
      slug: `${ORGANIZATION_SLUG_PREFIX}${name}-${key}`,
      subscription: {
        create: { plan: "solo", status: "active", paddleSubscriptionId: `sub_engine_${key}` },
      },
    },
  });

  return id;
}

export async function seedSubscriber(name: string): Promise<Subscriber> {
  return prisma.product.create({
    data: {
      organizationId: await seedOrganization(name),
      url: `https://${name}.example`,
      name,
      competitors: [],
      painPoints: [],
      exclusions: [],
    },
  });
}

export async function seedReadySubscriber(name: string): Promise<Subscriber> {
  const { id } = await seedSubscriber(name);
  return prisma.product.update({ where: { id }, data: { status: "ready" } });
}

export function phraseQuery(product: Subscriber, phrase: string) {
  return {
    product,
    source: "reddit",
    kind: "asking",
    spec: { type: "phrase", phrase },
  } satisfies SubscribeInput;
}

export async function storedQuery({ id }: Pick<SignalQuery, "id">) {
  return prisma.signalQuery.findUniqueOrThrow({ where: { id } });
}

function isQueryJob({ type }: EngineMessage): boolean {
  return type === "query.poll" || type === "query.collect";
}

export async function deliverQueryJobs(sources: SignalSources): Promise<void> {
  const jobs = sentJobs.splice(0);
  sentJobs.push(...jobs.filter((job) => !isQueryJob(job)));

  await consumeEngineBatch(
    batchOf(...jobs.filter(isQueryJob).map((job) => delivery(randomUUID(), job))),
    {
      "query.poll": async () => (message) => pollQueryJob(message, sources),
      "query.collect": async () => (message) => collectQueryJob(message, sources),
    },
  );
}

export async function deliverGradeJobs(): Promise<void> {
  const jobs = sentJobs.splice(0);
  await consumeEngineBatch(batchOf(...jobs.map((job) => delivery(randomUUID(), job))));
}

export async function gradeJobsOf({ id }: Subscriber): Promise<string[][]> {
  const jobs = sentJobs.flatMap((job) =>
    job.type === "signals.grade" && job.productId === id ? [job.signalIds] : [],
  );
  const signals = await prisma.signal.findMany({ select: { externalId: true, id: true } });
  const externalIds = new Map(signals.map((signal) => [signal.id, signal.externalId]));

  return jobs.map((ids) => ids.map((signalId) => externalIds.get(signalId) ?? signalId).toSorted());
}

export async function resetEngine(): Promise<void> {
  sentJobs.length = 0;
  outcomes.clear();
  serveDurableObjects();
  await prisma.organization.deleteMany({
    where: { slug: { startsWith: ORGANIZATION_SLUG_PREFIX } },
  });
  await prisma.product.deleteMany();
  await prisma.lead.deleteMany();
  await prisma.signalQuery.deleteMany();
  await prisma.signal.deleteMany();
  await prisma.person.deleteMany();
  await prisma.removedPerson.deleteMany();
  await prisma.providerUsage.deleteMany();
  await prisma.providerHealth.deleteMany();
}

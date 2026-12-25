import {
  prisma,
  repositories,
  type OrganizationSubscriptionStatus,
  type SignalQuery,
} from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { dispatchDueQueries } from "../../src/engine/dispatcher.js";
import { enqueue } from "../../src/engine/enqueue.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import {
  deliverQueryJobs,
  gradeJobsOf,
  memorySource,
  newSignal,
  phraseQuery,
  pollResult,
  resetEngine,
  seedSubscriber,
  storedQuery,
  type Subscriber,
} from "../helpers/engine-source.js";

const NOW = new Date();
const NEXT_RUN = new Date(NOW.getTime() + 3 * time.ONE_HOUR);

async function setSubscription(
  { organizationId }: Subscriber,
  status: OrganizationSubscriptionStatus,
): Promise<void> {
  await prisma.organizationSubscription.update({ where: { organizationId }, data: { status } });
}

beforeEach(async () => {
  await resetEngine();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("an organization that stops paying, on D1 (integration)", () => {
  it("loses its own searches and grades but not a shared search, until it pays again", async () => {
    const stop = vi.fn(async (_query: SignalQuery) => undefined);
    const { poll, sources } = memorySource({ lifecycle: { start: vi.fn(), stop } });
    const lapsing = await seedSubscriber("lapsing");
    const paying = await seedSubscriber("paying");
    const { query: own } = await subscribeProduct(phraseQuery(lapsing, "orbit sync"), NOW, sources);
    const { query: shared } = await subscribeProduct(
      phraseQuery(lapsing, "orbit login"),
      NOW,
      sources,
    );
    await subscribeProduct(phraseQuery(paying, "orbit login"), NOW, sources);
    await repositories.signalQuery.setExternalMonitorId(own.id, "monitor-1");
    sentJobs.length = 0;

    await setSubscription(lapsing, "past_due");
    await dispatchDueQueries(NOW, sources);
    await expect(storedQuery(own)).resolves.toMatchObject({
      externalMonitorId: "monitor-1",
      status: "active",
    });

    await setSubscription(lapsing, "canceled");
    await dispatchDueQueries(NOW, sources);
    expect(stop).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: own.id, externalMonitorId: "monitor-1" }),
    );
    await expect(storedQuery(own)).resolves.toMatchObject({
      externalMonitorId: null,
      status: "stopped",
    });
    await expect(storedQuery(shared)).resolves.toMatchObject({ status: "active" });

    poll.mockResolvedValueOnce(pollResult([newSignal("a")]));
    await enqueue({ type: "query.poll", queryId: shared.id });
    await deliverQueryJobs(sources);
    await expect(gradeJobsOf(paying)).resolves.toEqual([["a"]]);
    await expect(prisma.signalGrade.count({ where: { productId: lapsing.id } })).resolves.toBe(0);
    sentJobs.length = 0;

    await setSubscription(lapsing, "active");
    await dispatchDueQueries(NOW, sources);
    expect(sentJobs).toEqual([{ type: "query.poll", queryId: own.id }]);
    await expect(storedQuery(own)).resolves.toMatchObject({
      nextRunAt: NEXT_RUN,
      status: "active",
    });
  });
});

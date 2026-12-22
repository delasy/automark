import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { unstable_dev } from "wrangler";

type FixtureWorker = Awaited<ReturnType<typeof unstable_dev>>;

const FIXTURES = path.join(import.meta.dirname, "fixtures");
const BOOT_TIMEOUT_MS = 90_000;
const TEST_TIMEOUT_MS = 20_000;

describe("findUnique batching in the Worker runtime", () => {
  let worker: FixtureWorker;
  let persistTo: string;

  async function queryCount(): Promise<number> {
    const response = await worker.fetch("/queries");
    return Number(await response.text());
  }

  async function startedCount(): Promise<number> {
    const response = await worker.fetch("/started");
    return Number(await response.text());
  }

  async function untilStarted(total: number): Promise<void> {
    if ((await startedCount()) < total) {
      await untilStarted(total);
    }
  }

  beforeAll(async () => {
    persistTo = await mkdtemp(path.join(tmpdir(), "batch-tick-"));
    worker = await unstable_dev(path.join(FIXTURES, "batch-tick.worker.ts"), {
      config: path.join(FIXTURES, "batch-tick.wrangler.jsonc"),
      persistTo,
      logLevel: "none",
      experimental: { disableExperimentalWarning: true, disableDevRegistry: true },
    });
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await worker.stop();
    await rm(persistTo, { recursive: true, force: true });
  }, BOOT_TIMEOUT_MS);

  it(
    "keeps a later request's findUnique out of the batch an earlier request has pending",
    async () => {
      const before = await queryCount();
      const started = await startedCount();

      const earlier = worker.fetch("/find?id=earlier");
      await untilStarted(started + 1);
      await Promise.all([earlier, worker.fetch("/find?id=later")]);

      expect((await queryCount()) - before).toBe(2);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "answers a findUnique without leaving it parked on another request's timer",
    async () => {
      const started = await startedCount();
      const earlier = worker.fetch("/find?id=owner");
      await untilStarted(started + 1);
      const later = await worker.fetch("/find?id=parked");

      expect(later.status).toBe(200);
      expect((await earlier).status).toBe(200);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "still sends the findUniques one request starts together as one query",
    async () => {
      const before = await queryCount();

      const together = await worker.fetch("/find-together?id=together");

      expect(together.status).toBe(200);
      expect((await queryCount()) - before).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "keeps answering findUniques after a request leaves with one still pending",
    async () => {
      expect((await worker.fetch("/leave?id=gone")).status).toBe(200);

      const later = await worker.fetch("/find?id=after-leaving");

      expect(later.status).toBe(200);
    },
    TEST_TIMEOUT_MS,
  );
});

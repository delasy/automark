import { Prisma, prisma, repositories } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { deleteOldSignals } from "../../src/engine/cleanup.js";
import { resetEngine, seedSubscriber, type Subscriber } from "../helpers/engine-source.js";

const TEST_TIMEOUT_MS = 60_000;
const DAILY_LIMIT = 500 * 50;
const NOW = new Date("2026-06-20T07:00:00.000Z");
const OLD = new Date(NOW.getTime() - 30 * time.ONE_DAY - 1);
const YOUNG = new Date(NOW.getTime() - 30 * time.ONE_DAY);

async function seedSignals(prefix: string, count: number, createdAt: Date): Promise<void> {
  await prisma.$executeRaw(Prisma.sql`
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${count})
    INSERT INTO "signal" (
      "id", "source", "externalId", "kind", "url", "text", "postedAt", "createdAt"
    )
    SELECT ${prefix} || i, 'reddit', ${prefix} || i, 'asking',
      'https://forum.example/posts/' || i, 'Invented post', ${createdAt}, ${createdAt}
    FROM n
  `);
}

async function seedGrade(
  { id: productId, teamId }: Subscriber,
  signalId: string,
  data: Partial<Prisma.SignalGradeUncheckedCreateInput>,
): Promise<void> {
  await prisma.signalGrade.create({
    data: { productId, signalId, teamId, createdAt: OLD, ...data },
  });
}

async function storedSignalIds(): Promise<string[]> {
  const signals = await prisma.signal.findMany({ select: { id: true }, orderBy: { id: "asc" } });
  return signals.map(({ id }) => id);
}

beforeEach(async () => {
  await resetEngine();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("the daily cleanup on D1 (integration)", () => {
  it(
    "works a backlog off up to its daily limit, and keeps leads and what is behind them",
    async () => {
      const finder = await seedSubscriber("finder");
      const other = await seedSubscriber("other");
      await seedSignals("old-", DAILY_LIMIT + 1, OLD);
      await seedSignals("young-", 1, YOUNG);
      await seedSignals("lead-", 1, OLD);
      const person = await prisma.person.create({
        data: { profileUrl: "https://forum.example/user/ada", createdAt: OLD },
      });
      const { lead } = await repositories.lead.upsertForPerson({
        personKey: person.profileUrl,
        productId: finder.id,
        teamId: finder.teamId,
        topScore: 90,
        topSignalId: "lead-1",
      });
      await seedGrade(finder, "lead-1", { gradedAt: OLD, leadId: lead.id, score: 90 });
      await seedGrade(other, "lead-1", { gradedAt: OLD, score: 10 });
      await seedGrade(other, "young-1", { gradedAt: YOUNG, score: 10 });

      await deleteOldSignals(NOW);
      await expect(prisma.signal.count({ where: { createdAt: OLD } })).resolves.toBe(2);
      await expect(prisma.signalGrade.count()).resolves.toBe(3);

      for (const _run of ["finishes", "changes nothing"]) {
        await deleteOldSignals(NOW);
        await expect(storedSignalIds()).resolves.toEqual(["lead-1", "young-1"]);
        const grades = await prisma.signalGrade.findMany({ orderBy: { signalId: "asc" } });
        expect(grades.map(({ productId, signalId }) => [signalId, productId])).toEqual([
          ["lead-1", finder.id],
          ["young-1", other.id],
        ]);
      }

      await expect(repositories.lead.findById(lead.id)).resolves.toMatchObject({
        topSignalId: "lead-1",
      });
      await expect(prisma.person.count()).resolves.toBe(1);
    },
    TEST_TIMEOUT_MS,
  );
});

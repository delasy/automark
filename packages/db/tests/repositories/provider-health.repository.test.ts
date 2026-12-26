import { describe, expect, it } from "vitest";
import { ProviderHealthRepository } from "../../src/repositories/provider-health.repository.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();

const NOW = new Date("2026-06-01T12:00:00.000Z");
const HOUR_LATER = new Date("2026-06-01T13:00:00.000Z");
const TWO_HOURS_LATER = new Date("2026-06-01T14:00:00.000Z");

function health(): ProviderHealthRepository {
  return new ProviderHealthRepository(d1.client);
}

describe("ProviderHealthRepository on D1", () => {
  it("counts failures in a row per provider, racing ones included, until a success", async () => {
    const counts = await Promise.all(
      Array.from({ length: 5 }, async () => health().recordFailure("socialdata")),
    );
    expect(counts.toSorted()).toEqual([1, 2, 3, 4, 5]);
    await expect(health().recordFailure("apify")).resolves.toBe(1);

    await health().recordSuccess("socialdata");

    await expect(health().recordFailure("socialdata")).resolves.toBe(1);
    await expect(health().recordFailure("apify")).resolves.toBe(2);
    await expect(health().find("treg")).resolves.toBeNull();
  });

  it("reports a suspension only to the call that started it, until it ends or a success", async () => {
    const until = HOUR_LATER;
    const suspend = async (now: Date, end: Date) =>
      health().suspend({ now, provider: "socialdata", until: end });

    await expect(suspend(NOW, until)).resolves.toBe(true);
    await expect(suspend(NOW, TWO_HOURS_LATER)).resolves.toBe(false);
    await expect(health().find("socialdata")).resolves.toMatchObject({ suspendedUntil: until });

    await expect(suspend(HOUR_LATER, TWO_HOURS_LATER)).resolves.toBe(true);
    await expect(health().find("socialdata")).resolves.toMatchObject({
      suspendedUntil: TWO_HOURS_LATER,
    });

    await health().recordSuccess("socialdata");
    await expect(health().find("socialdata")).resolves.toMatchObject({ suspendedUntil: null });
    await expect(suspend(NOW, until)).resolves.toBe(true);
  });

  it("keeps a suspension that started after the answered call was made", async () => {
    const provider = "openrouter";
    await health().suspend({ now: HOUR_LATER, provider, until: TWO_HOURS_LATER });

    await health().recordSuccess(provider, NOW);
    await expect(health().find(provider)).resolves.toMatchObject({
      suspendedUntil: TWO_HOURS_LATER,
    });

    await health().recordSuccess(provider, HOUR_LATER);
    await expect(health().find(provider)).resolves.toMatchObject({ suspendedUntil: null });
  });

  it("remembers since when a provider answers, not each answer after that", async () => {
    await health().recordSuccess("openrouter");
    const first = await health().find("openrouter");
    expect(first).toMatchObject({ failureCount: 0, suspendedUntil: null });

    await health().recordSuccess("openrouter");
    await expect(health().find("openrouter")).resolves.toEqual(first);
  });
});

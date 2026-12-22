import { httpStatus, isReservedTeamSlug, time } from "@automark/shared/constants";
import type { TeamSuggestionResponse } from "@automark/shared/dtos";
import { isPossibleTeamSlug } from "@automark/shared/validators";
import fc from "fast-check";
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionClient } from "../helpers/session-client.js";

const { mockGetSession } = vi.hoisted(() => ({
  mockGetSession: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("../../src/lib/auth.js", () => ({
  auth: {
    api: { getSession: async () => ({ headers: new Headers(), response: await mockGetSession() }) },
    handler: vi.fn(),
  },
}));

const { app } = await import("../../src/app.js");
const { prisma } = await import("@automark/db");
const web = sessionClient(app, mockGetSession);

const PROPERTY_TIMEOUT_MS = time.TWO_MINUTES;
const tag = randomUUID().slice(0, 8);

async function suggestionFor(email: string): Promise<TeamSuggestionResponse["data"]> {
  const res = await web({ id: randomUUID(), email }, "GET", "/onboarding/team-suggestion");
  expect(res.status).toBe(httpStatus.OK);
  return ((await res.json()) as TeamSuggestionResponse).data;
}

async function seedTeamSlugs(slugs: readonly string[]): Promise<void> {
  await prisma.team.createMany({
    data: slugs.map((slug) => ({ name: `Taken ${slug}`, slug })),
  });
}

function uniqueLabel(): string {
  return `ob${randomUUID().replaceAll("-", "").slice(0, 10)}`;
}

const takenSlugs: string[] = [];

beforeEach(() => {
  mockGetSession.mockReset();
});

afterAll(async () => {
  await prisma.team.deleteMany({ where: { slug: { in: takenSlugs } } });
});

describe("GET /api/onboarding/team-suggestion (integration)", () => {
  it("suggests the title-cased domain and its slug for a custom domain", async () => {
    const label = uniqueLabel();

    expect(await suggestionFor(`ada@mail.${label}-labs.co.uk`)).toEqual({
      name: `${label.charAt(0).toUpperCase()}${label.slice(1)} Labs`,
      slug: `${label}-labs`,
    });
  });

  it("suggests Automark and the first free of automark, automark-2 … for ada@automark.example", async () => {
    const candidates = [
      "automark",
      ...Array.from({ length: 98 }, (_, i) => `automark-${String(i + 2)}`),
    ];
    const taken = await prisma.team.findMany({
      where: { slug: { in: candidates }, deletedAt: null },
      select: { slug: true },
    });
    const takenSet = new Set(taken.map((team) => team.slug));
    const expected = candidates.find((slug) => !isReservedTeamSlug(slug) && !takenSet.has(slug));

    expect(await suggestionFor(`ada-${tag}@automark.example`)).toEqual({
      name: "Automark",
      slug: expected,
    });
  });

  it("moves to -2 when the base slug is taken, and past a reserved base", async () => {
    const label = uniqueLabel();
    takenSlugs.push(label);
    await seedTeamSlugs([label]);

    expect(await suggestionFor(`ada@${label}.io`)).toMatchObject({ slug: `${label}-2` });
    expect(await suggestionFor(`ada-${tag}@support.io`)).toMatchObject({
      name: "Support",
      slug: "support-2",
    });
  });

  it("ignores a soft-deleted team holding the base slug", async () => {
    const label = uniqueLabel();
    takenSlugs.push(label);
    await prisma.team.create({ data: { name: "Gone", slug: label, deletedAt: new Date() } });

    expect(await suggestionFor(`ada@${label}.io`)).toMatchObject({ slug: label });
  });

  it("suggests empty values for a free-mail address", async () => {
    expect(await suggestionFor(`ada-${tag}@gmail.com`)).toEqual({ name: "", slug: "" });
  });

  it("suggests empty values once every slug variant is taken", async () => {
    const label = uniqueLabel();
    const variants = [label, ...Array.from({ length: 98 }, (_, i) => `${label}-${String(i + 2)}`)];
    takenSlugs.push(...variants);
    await seedTeamSlugs(variants);

    expect(await suggestionFor(`ada@${label}.io`)).toEqual({ name: "", slug: "" });
  });

  it(
    "returns a slug that is valid, not reserved and not taken, the first such variant",
    async () => {
      await fc.assert(
        fc.asyncProperty(fc.uniqueArray(fc.integer({ min: 1, max: 6 })), async (takenVariants) => {
          const label = uniqueLabel();
          const variant = (n: number): string => (n === 1 ? label : `${label}-${String(n)}`);
          const taken = takenVariants.map(variant);
          takenSlugs.push(...taken);
          await seedTeamSlugs(taken);

          const { slug } = await suggestionFor(`ada@${label}.dev`);

          expect(isPossibleTeamSlug(slug)).toBe(true);
          expect(await prisma.team.count({ where: { slug, deletedAt: null } })).toBe(0);
          const first = [1, 2, 3, 4, 5, 6, 7].find((n) => !takenVariants.includes(n)) ?? 0;
          expect(slug).toBe(variant(first));
        }),
        { numRuns: 8, examples: [[[1]], [[1, 2, 3]], [[2]]] },
      );
    },
    PROPERTY_TIMEOUT_MS,
  );

  it("answers 401 when signed out", async () => {
    mockGetSession.mockResolvedValue(null);

    expect((await app.request("/api/onboarding/team-suggestion")).status).toBe(
      httpStatus.UNAUTHORIZED,
    );
  });
});

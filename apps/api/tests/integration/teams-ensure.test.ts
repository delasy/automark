import { errors, httpStatus, time } from "@huglead/shared/constants";
import type { ErrorResponse, TeamDto, TeamResponse } from "@huglead/shared/dtos";
import fc from "fast-check";
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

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
const { prisma } = await import("@huglead/db");

const PROPERTY_TIMEOUT_MS = time.TWO_MINUTES;
const DEFAULT_SLUG = /^team-[0-9a-f]{8}$/;

interface Person {
  email: string;
  emailVerified: boolean;
  id: string;
  name: string;
}

const personIds: string[] = [];

async function signUp(name: string, emailVerified = true): Promise<Person> {
  const id = randomUUID();
  personIds.push(id);

  return prisma.user.create({
    data: { id, email: `ensure-${id}@example.com`, name, emailVerified },
  });
}

function signIn(person: Person): void {
  mockGetSession.mockResolvedValue({
    user: { ...person, image: null },
    session: { id: "s_1", userId: person.id, expiresAt: new Date("2099-01-01T00:00:00.000Z") },
  });
}

async function ensure(): Promise<Response> {
  return app.request("/api/teams/ensure", { method: "POST" });
}

async function ensuredTeam(): Promise<TeamDto> {
  const res = await ensure();
  expect(res.status).toBe(httpStatus.OK);

  return ((await res.json()) as TeamResponse).data;
}

async function teamCountOf(person: Person): Promise<number> {
  return prisma.team.count({ where: { members: { some: { userId: person.id } } } });
}

beforeEach(() => {
  mockGetSession.mockReset();
});

afterAll(async () => {
  await prisma.team.deleteMany({ where: { members: { some: { userId: { in: personIds } } } } });
  await prisma.user.deleteMany({ where: { id: { in: personIds } } });
  await prisma.$disconnect();
});

describe("POST /api/teams/ensure (integration)", () => {
  it("creates a team the person owns, named after them, and makes it their last team", async () => {
    const person = await signUp("Ada Lovelace");
    signIn(person);

    const team = await ensuredTeam();

    expect(team).toMatchObject({
      name: "Ada Lovelace's team",
      onboardingRequired: true,
      slug: expect.stringMatching(DEFAULT_SLUG),
      viewerRole: "owner",
    });
    const user = await prisma.user.findUnique({ where: { id: person.id } });
    expect(user?.lastTeamId).toBe(team.id);
  });

  it.each(["", "Ada https://example.com", "x".repeat(300)])(
    "still gives a team to a person whose account name is %j",
    async (name) => {
      signIn(await signUp(name));

      expect((await ensuredTeam()).viewerRole).toBe("owner");
    },
  );

  it("returns the team an invited person joined and gives them none of their own", async () => {
    const owner = await signUp("Team Owner");
    const invited = await signUp("Invited Person");
    const joined = await prisma.team.create({
      data: {
        name: "Joined Team",
        slug: `ensure-${randomUUID().slice(0, 8)}`,
        members: {
          create: [
            { userId: owner.id, role: "owner" },
            { userId: invited.id, role: "member" },
          ],
        },
      },
    });
    signIn(invited);

    const team = await ensuredTeam();

    expect(team).toMatchObject({ id: joined.id, onboardingRequired: false, viewerRole: "member" });
    expect(await teamCountOf(invited)).toBe(1);
  });

  it(
    "leaves a person with one team, however many times and however quickly it is called",
    async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(fc.integer({ min: 1, max: 3 }), { minLength: 1, maxLength: 3 }),
          async (batches) => {
            const person = await signUp("Quick Clicker");
            signIn(person);
            const ids = new Set<string>();

            for (const parallelCalls of batches) {
              const teams = await Promise.all(Array.from({ length: parallelCalls }, ensuredTeam));
              teams.forEach((team) => ids.add(team.id));
            }

            expect(ids.size).toBe(1);
            expect(await teamCountOf(person)).toBe(1);
          },
        ),
        { numRuns: 15, examples: [[[3, 3, 3]]] },
      );
    },
    PROPERTY_TIMEOUT_MS,
  );

  it("refuses a signed-out caller", async () => {
    mockGetSession.mockResolvedValue(null);

    const res = await ensure();

    expect(res.status).toBe(httpStatus.UNAUTHORIZED);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.UNAUTHORIZED);
  });

  it("refuses a person whose email is not verified and creates no team", async () => {
    const person = await signUp("Not Verified", false);
    signIn(person);

    const res = await ensure();

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(await teamCountOf(person)).toBe(0);
  });
});

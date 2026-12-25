import { errors, httpStatus, time } from "@huglead/shared/constants";
import type { ErrorResponse, OrganizationDto, OrganizationResponse } from "@huglead/shared/dtos";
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
const DEFAULT_SLUG = /^org-[0-9a-f]{8}$/;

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
  return app.request("/api/organizations/ensure", { method: "POST" });
}

async function ensuredOrganization(): Promise<OrganizationDto> {
  const res = await ensure();
  expect(res.status).toBe(httpStatus.OK);

  return ((await res.json()) as OrganizationResponse).data;
}

async function organizationCountOf(person: Person): Promise<number> {
  return prisma.organization.count({ where: { members: { some: { userId: person.id } } } });
}

beforeEach(() => {
  mockGetSession.mockReset();
});

afterAll(async () => {
  await prisma.organization.deleteMany({
    where: { members: { some: { userId: { in: personIds } } } },
  });
  await prisma.user.deleteMany({ where: { id: { in: personIds } } });
  await prisma.$disconnect();
});

describe("POST /api/organizations/ensure (integration)", () => {
  it("creates an organization the person owns, named after them, and makes it their last organization", async () => {
    const person = await signUp("Ada Lovelace");
    signIn(person);

    const organization = await ensuredOrganization();

    expect(organization).toMatchObject({
      name: "Ada Lovelace's organization",
      onboardingRequired: true,
      slug: expect.stringMatching(DEFAULT_SLUG),
      viewerRole: "owner",
    });
    const user = await prisma.user.findUnique({ where: { id: person.id } });
    expect(user?.lastOrganizationId).toBe(organization.id);
  });

  it.each(["", "Ada https://example.com", "x".repeat(300)])(
    "still gives an organization to a person whose account name is %j",
    async (name) => {
      signIn(await signUp(name));

      expect((await ensuredOrganization()).viewerRole).toBe("owner");
    },
  );

  it("returns the organization an invited person joined and gives them none of their own", async () => {
    const owner = await signUp("Organization Owner");
    const invited = await signUp("Invited Person");
    const joined = await prisma.organization.create({
      data: {
        name: "Joined Organization",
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

    const organization = await ensuredOrganization();

    expect(organization).toMatchObject({
      id: joined.id,
      onboardingRequired: false,
      viewerRole: "member",
    });
    expect(await organizationCountOf(invited)).toBe(1);
  });

  it(
    "leaves a person with one organization, however many times and however quickly it is called",
    async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(fc.integer({ min: 1, max: 3 }), { minLength: 1, maxLength: 3 }),
          async (batches) => {
            const person = await signUp("Quick Clicker");
            signIn(person);
            const ids = new Set<string>();

            for (const parallelCalls of batches) {
              const organizations = await Promise.all(
                Array.from({ length: parallelCalls }, ensuredOrganization),
              );
              organizations.forEach((organization) => ids.add(organization.id));
            }

            expect(ids.size).toBe(1);
            expect(await organizationCountOf(person)).toBe(1);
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

  it("refuses a person whose email is not verified and creates no organization", async () => {
    const person = await signUp("Not Verified", false);
    signIn(person);

    const res = await ensure();

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(await organizationCountOf(person)).toBe(0);
  });
});

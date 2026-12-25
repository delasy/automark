import { e2e, errors, httpStatus, limits } from "@huglead/shared/constants";
import {
  OrganizationRosterResponseSchema,
  type ErrorResponse,
  type LastOrganizationResponse,
  type OrganizationListResponse,
  type OrganizationMembershipResponse,
  type OrganizationResponse,
  type SlugAvailableResponse,
  type SuccessResponse,
} from "@huglead/shared/dtos";
import {
  organizationSlugSchema,
  type CreateOrganizationBody,
  type UpdateOrganizationBody,
} from "@huglead/shared/validators";
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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

const ownerEmail = `organizations-owner-${randomUUID()}@example.com`;
const outsiderEmail = `organizations-outsider-${randomUUID()}@example.com`;
const slugPrefix = `t${randomUUID().slice(0, 6)}`;

const WEB_APP_DIR = new URL("../../../web/src/app/", import.meta.url);
const ROUTE_GROUP = /^\(.+\)$/;
const NON_SEGMENT = /^[[_@]/;

function topLevelWebSegments(dir: URL): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (!entry.isDirectory() || NON_SEGMENT.test(entry.name)) {
      return [];
    }

    return ROUTE_GROUP.test(entry.name)
      ? topLevelWebSegments(new URL(`${entry.name}/`, dir))
      : [entry.name];
  });
}

const webSegments = [...new Set(topLevelWebSegments(WEB_APP_DIR))]
  .filter((segment) => organizationSlugSchema.safeParse(segment).success)
  .sort();

let ownerId: string;
let outsiderId: string;
let homeOrganizationId: string;

function liveSubscription() {
  return {
    create: {
      plan: "organization" as const,
      paddleSubscriptionId: `sub_${randomUUID()}`,
      status: "active" as const,
    },
  };
}

function authedSession(id: string, email: string) {
  return {
    user: {
      id,
      email,
      name: "Organizations Integration",
      emailVerified: true,
      createdAt: new Date("2026-04-01T00:00:00.000Z"),
      updatedAt: new Date("2026-04-01T00:00:00.000Z"),
      image: null,
    },
    session: {
      id: "s_1",
      userId: id,
      expiresAt: new Date("2099-01-01T00:00:00.000Z"),
    },
  };
}

beforeAll(async () => {
  const owner = await prisma.user.create({
    data: { id: randomUUID(), email: ownerEmail, name: "Organizations Owner", emailVerified: true },
  });
  ownerId = owner.id;

  const outsider = await prisma.user.create({
    data: {
      id: randomUUID(),
      email: outsiderEmail,
      name: "Organizations Outsider",
      emailVerified: true,
    },
  });
  outsiderId = outsider.id;

  const home = await prisma.organization.create({
    data: {
      name: "Owner Home",
      slug: `${slugPrefix}-home`,
      subscription: liveSubscription(),
      members: { create: { userId: ownerId, role: "owner" } },
    },
  });
  homeOrganizationId = home.id;
});

afterAll(async () => {
  await prisma.organization.deleteMany({
    where: { members: { some: { userId: { in: [ownerId, outsiderId] } } } },
  });
  await prisma.user.deleteMany({ where: { id: { in: [ownerId, outsiderId] } } });
  await prisma.$disconnect();
});

beforeEach(async () => {
  mockGetSession.mockReset();
  await prisma.organization.deleteMany({
    where: { members: { some: { userId: ownerId } }, subscription: null },
  });
});

describe("POST /api/organizations (integration)", () => {
  it("creates an organization with an owner membership and sets the creator's last organization", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const body: CreateOrganizationBody = {
      name: "Created Organization",
      slug: `${slugPrefix}-created`,
    };
    const res = await app.request("/api/organizations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(res.status).toBe(httpStatus.CREATED);
    const json = (await res.json()) as OrganizationResponse;
    expect(json.success).toBe(true);
    expect(json.data.name).toBe("Created Organization");
    expect(json.data.slug).toBe(`${slugPrefix}-created`);
    expect(json.data.viewerRole).toBe("owner");

    const member = await prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId: json.data.id, userId: ownerId } },
    });
    expect(member?.role).toBe("owner");

    const user = await prisma.user.findUnique({ where: { id: ownerId } });
    expect(user?.lastOrganizationId).toBe(json.data.id);
  });

  it("returns a roster for the created organization that parses with the shared roster schema", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const body: CreateOrganizationBody = {
      name: "Roster Organization",
      slug: `${slugPrefix}-roster`,
    };
    const created = await app.request("/api/organizations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    expect(created.status).toBe(httpStatus.CREATED);
    const organization = (await created.json()) as OrganizationResponse;

    const res = await app.request(`/api/organizations/${organization.data.id}/members`);
    expect(res.status).toBe(httpStatus.OK);

    const roster = OrganizationRosterResponseSchema.parse(await res.json());
    expect(roster.data.members).toEqual([
      expect.objectContaining({ userId: ownerId, role: "owner" }),
    ]);
  });

  it("returns 400 INVALID_DATA for an invalid slug format", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await app.request("/api/organizations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Bad Slug", slug: "-bad-" }),
    });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.INVALID_DATA);
  });

  it("returns 400 INVALID_DATA when the organization name contains a link", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const body: CreateOrganizationBody = {
      name: "Join us at www.evil.com",
      slug: `${slugPrefix}-linky`,
    };
    const res = await app.request("/api/organizations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    const json = (await res.json()) as ErrorResponse;
    expect(json.message).toBe(errors.INVALID_DATA);
    expect(json.details?.map((detail) => detail.message)).toContain("Cannot contain links");
  });

  it("returns 400 INVALID_DATA when the organization name contains angle brackets", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const body: CreateOrganizationBody = {
      name: "Organization <Rocket>",
      slug: `${slugPrefix}-brackets`,
    };
    const res = await app.request("/api/organizations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    const json = (await res.json()) as ErrorResponse;
    expect(json.message).toBe(errors.INVALID_DATA);
    expect(json.details?.map((detail) => detail.message)).toContain(
      "Cannot contain < or > characters",
    );
  });

  it("returns 409 CONFLICT for a reserved slug", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await app.request("/api/organizations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Reserved", slug: "settings" }),
    });

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.CONFLICT);
  });

  it("returns 409 CONFLICT when the slug is already taken", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const slug = `${slugPrefix}-dup`;
    const first = await app.request("/api/organizations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "First", slug }),
    });
    expect(first.status).toBe(httpStatus.CREATED);

    const second = await app.request("/api/organizations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Second", slug }),
    });

    expect(second.status).toBe(httpStatus.CONFLICT);
    expect(((await second.json()) as ErrorResponse).message).toBe(errors.CONFLICT);
  });
});

describe("POST /api/organizations with unpaid organizations (integration)", () => {
  async function create(slug: string): Promise<number> {
    const body: CreateOrganizationBody = { name: "Unpaid Organization", slug };
    const res = await app.request("/api/organizations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    return res.status;
  }

  it("refuses a third, also when all are asked for at once, until one is paid for", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    const slugs = Array.from({ length: 5 }, (_, index) => `${slugPrefix}-unpaid-${String(index)}`);

    const statuses = await Promise.all(slugs.map(async (slug) => create(slug)));

    expect(statuses.toSorted()).toEqual([
      ...Array.from({ length: limits.MAX_UNPAID_ORGANIZATIONS_PER_USER }, () => httpStatus.CREATED),
      ...Array.from({ length: 3 }, () => httpStatus.CONFLICT),
    ]);

    const { id } = await prisma.organization.findFirstOrThrow({
      where: { slug: { in: slugs } },
    });
    await prisma.organization.update({
      where: { id },
      data: { subscription: liveSubscription() },
    });
    await expect(create(`${slugPrefix}-unpaid-next`)).resolves.toBe(httpStatus.CREATED);
  });
});

describe("POST /api/organizations plan access (integration)", () => {
  async function createOrganization(
    slug: string,
    headers: Record<string, string>,
  ): Promise<Response> {
    const body: CreateOrganizationBody = { name: "Access Organization", slug };

    return app.request("/api/organizations", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  }

  async function readSubscription(organizationId: string) {
    return prisma.organizationSubscription.findUnique({ where: { organizationId } });
  }

  it("keeps a new organization locked, with no plan, until its owner checks out", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await createOrganization(`${slugPrefix}-locked`, {});

    expect(res.status).toBe(httpStatus.CREATED);
    const json = (await res.json()) as OrganizationResponse;
    expect(json.data).toMatchObject({ accessState: "restricted", onboardingRequired: true });
    expect(await readSubscription(json.data.id)).toBeNull();
  });

  it("seeds an E2E fixture organization an active Organization subscription, unlocked", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await createOrganization(`${slugPrefix}-fixture`, {
      [e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER]: e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE,
    });

    expect(res.status).toBe(httpStatus.CREATED);
    const json = (await res.json()) as OrganizationResponse;
    expect(json.data).toMatchObject({ accessState: "normal", onboardingRequired: false });
    expect(await readSubscription(json.data.id)).toMatchObject({
      plan: "organization",
      status: "active",
    });
  });

  it("keeps an organization sent with an unknown fixture value locked", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await createOrganization(`${slugPrefix}-notfixture`, {
      [e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER]: "nope",
    });

    expect(res.status).toBe(httpStatus.CREATED);
    const json = (await res.json()) as OrganizationResponse;
    expect(json.data).toMatchObject({ accessState: "restricted", onboardingRequired: true });
    expect(await readSubscription(json.data.id)).toBeNull();
  });
});

describe("GET /api/organizations (integration)", () => {
  it("lists the organizations the current user is a member of", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request("/api/organizations");
    expect(res.status).toBe(httpStatus.OK);

    const json = (await res.json()) as OrganizationListResponse;
    expect(json.success).toBe(true);
    expect(json.data.some((t) => t.id === homeOrganizationId)).toBe(true);
    expect(json.data.every((t) => t.viewerRole === "owner")).toBe(true);
  });

  it("names the organization the user last opened, even when it is not the newest", async () => {
    const email = `organizations-list-last-${randomUUID()}@example.com`;
    const user = await prisma.user.create({
      data: { id: randomUUID(), email, name: "List Last", emailVerified: true },
    });
    const older = await prisma.organization.create({
      data: {
        name: "Older",
        slug: `${slugPrefix}-list-older`,
        subscription: liveSubscription(),
        members: { create: { userId: user.id, role: "owner" } },
      },
    });
    await prisma.organization.create({
      data: {
        name: "Newer",
        slug: `${slugPrefix}-list-newer`,
        subscription: liveSubscription(),
        members: { create: { userId: user.id, role: "owner" } },
      },
    });

    try {
      mockGetSession.mockResolvedValue(authedSession(user.id, email));

      const seen = await app.request(`/api/organizations/${older.id}/seen`, { method: "POST" });
      expect(seen.status).toBe(httpStatus.OK);

      const res = await app.request("/api/organizations");
      expect(res.status).toBe(httpStatus.OK);
      const json = (await res.json()) as OrganizationListResponse;
      expect(json.lastOrganizationId).toBe(older.id);
    } finally {
      await prisma.user.update({ where: { id: user.id }, data: { lastOrganizationId: null } });
      await prisma.organization.deleteMany({ where: { members: { some: { userId: user.id } } } });
      await prisma.user.delete({ where: { id: user.id } });
    }
  });

  it("returns a null lastOrganizationId when the last organization is no longer accessible", async () => {
    const email = `organizations-list-gone-${randomUUID()}@example.com`;
    const user = await prisma.user.create({
      data: { id: randomUUID(), email, name: "List Gone", emailVerified: true },
    });
    await prisma.organization.create({
      data: {
        name: "Kept",
        slug: `${slugPrefix}-list-kept`,
        subscription: liveSubscription(),
        members: { create: { userId: user.id, role: "owner" } },
      },
    });
    const gone = await prisma.organization.create({
      data: {
        name: "Gone",
        slug: `${slugPrefix}-list-gone`,
        deletedAt: new Date(),
        members: { create: { userId: user.id, role: "owner" } },
      },
    });
    await prisma.user.update({ where: { id: user.id }, data: { lastOrganizationId: gone.id } });

    try {
      mockGetSession.mockResolvedValue(authedSession(user.id, email));

      const res = await app.request("/api/organizations");
      expect(res.status).toBe(httpStatus.OK);
      const json = (await res.json()) as OrganizationListResponse;
      expect(json.lastOrganizationId).toBeNull();
    } finally {
      await prisma.user.update({ where: { id: user.id }, data: { lastOrganizationId: null } });
      await prisma.organization.deleteMany({ where: { members: { some: { userId: user.id } } } });
      await prisma.user.delete({ where: { id: user.id } });
    }
  });
});

describe("GET /api/organizations/membership (integration)", () => {
  async function membershipOf(userId: string, email: string, slug: string): Promise<boolean> {
    mockGetSession.mockResolvedValueOnce(authedSession(userId, email));

    const res = await app.request(`/api/organizations/membership?slug=${slug}`);
    expect(res.status).toBe(httpStatus.OK);

    return ((await res.json()) as OrganizationMembershipResponse).data.member;
  }

  it("tells the caller whether they belong to the organization with the slug", async () => {
    await expect(membershipOf(ownerId, ownerEmail, `${slugPrefix}-home`)).resolves.toBe(true);
    await expect(membershipOf(outsiderId, outsiderEmail, `${slugPrefix}-home`)).resolves.toBe(
      false,
    );
  });
});

describe("GET /api/organizations/slug-available (integration)", () => {
  it("reports an unused slug as available", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/organizations/slug-available?slug=${slugPrefix}-free`);
    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as SlugAvailableResponse).data).toEqual({ available: true });
  });

  it("reports a taken slug as unavailable", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/organizations/slug-available?slug=${slugPrefix}-home`);
    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as SlugAvailableResponse).data).toEqual({
      available: false,
      reason: "taken",
    });
  });

  it("excludes the given organization so re-saving your own slug reads as available", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await app.request(
      `/api/organizations/slug-available?slug=${slugPrefix}-home&excludeOrganizationId=${homeOrganizationId}`,
    );
    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as SlugAvailableResponse).data).toEqual({ available: true });
  });

  it("reports a reserved word as unavailable", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await app.request("/api/organizations/slug-available?slug=settings");
    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as SlugAvailableResponse).data).toEqual({
      available: false,
      reason: "reserved",
    });
  });

  it("finds the web app's top-level routes to check", () => {
    expect(webSegments).toEqual(expect.arrayContaining(["login", "pricing", "signup"]));
  });

  it.each(webSegments)(
    "reports %s, a top-level web route an organization url would lose to, as reserved",
    async (slug) => {
      mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

      const res = await app.request(`/api/organizations/slug-available?slug=${slug}`);
      expect(res.status).toBe(httpStatus.OK);
      expect(((await res.json()) as SlugAvailableResponse).data).toEqual({
        available: false,
        reason: "reserved",
      });
    },
  );

  it("leaves a slug that merely starts with a reserved word available", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await app.request("/api/organizations/slug-available?slug=pricing-co");
    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as SlugAvailableResponse).data).toEqual({ available: true });
  });

  it("reports an invalid format as unavailable", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await app.request("/api/organizations/slug-available?slug=ab");
    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as SlugAvailableResponse).data).toEqual({
      available: false,
      reason: "invalid",
    });
  });
});

describe("the organization's access state on organization reads (integration)", () => {
  it("answers the same access state on every organization read, subscribed or not", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    const paid = await prisma.organization.create({
      data: {
        name: "Paid access",
        slug: `${slugPrefix}-paid-access`,
        subscription: liveSubscription(),
        members: { create: { userId: ownerId, role: "owner" } },
      },
    });
    const unpaid = await prisma.organization.create({
      data: {
        name: "Unpaid access",
        slug: `${slugPrefix}-unpaid-access`,
        members: { create: { userId: ownerId, role: "owner" } },
      },
    });
    const { lastOrganizationId } = await prisma.user.findUniqueOrThrow({
      where: { id: ownerId },
      select: { lastOrganizationId: true },
    });

    const renamed = async (organizationId: string) => {
      const body: UpdateOrganizationBody = { name: "Renamed access" };
      const res = await app.request(`/api/organizations/${organizationId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      expect(res.status).toBe(httpStatus.OK);
      return ((await res.json()) as OrganizationResponse).data;
    };
    const listed = async (organizationId: string) => {
      const res = await app.request("/api/organizations");
      expect(res.status).toBe(httpStatus.OK);
      return ((await res.json()) as OrganizationListResponse).data.find(
        (organization) => organization.id === organizationId,
      );
    };
    const landedOn = async (organizationId: string) => {
      await prisma.user.update({
        where: { id: ownerId },
        data: { lastOrganizationId: organizationId },
      });
      const res = await app.request("/api/organizations/last");
      expect(res.status).toBe(httpStatus.OK);
      return ((await res.json()) as LastOrganizationResponse).data.organization;
    };
    const paidPlan = { id: paid.id, accessState: "normal", onboardingRequired: false };
    const unpaidPlan = { id: unpaid.id, accessState: "restricted", onboardingRequired: true };

    try {
      expect(await renamed(paid.id)).toMatchObject(paidPlan);
      expect(await listed(paid.id)).toMatchObject(paidPlan);
      expect(await landedOn(paid.id)).toMatchObject(paidPlan);
      expect(await renamed(unpaid.id)).toMatchObject(unpaidPlan);
      expect(await listed(unpaid.id)).toMatchObject(unpaidPlan);
      expect(await landedOn(unpaid.id)).toMatchObject(unpaidPlan);
    } finally {
      await prisma.user.update({ where: { id: ownerId }, data: { lastOrganizationId } });
    }
  });
});

describe("PATCH /api/organizations/:organizationId (integration)", () => {
  it("updates the name and slug for the owner", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const created = await prisma.organization.create({
      data: {
        name: "Editable",
        slug: `${slugPrefix}-edit`,
        subscription: liveSubscription(),
        members: { create: { userId: ownerId, role: "owner" } },
      },
    });

    const body: UpdateOrganizationBody = { name: "Edited", slug: `${slugPrefix}-edited` };
    const res = await app.request(`/api/organizations/${created.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as OrganizationResponse;
    expect(json.data.name).toBe("Edited");
    expect(json.data.slug).toBe(`${slugPrefix}-edited`);

    const row = await prisma.organization.findUnique({ where: { id: created.id } });
    expect(row?.slug).toBe(`${slugPrefix}-edited`);
  });

  it("returns 400 INVALID_DATA when the updated organization name contains a link", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const body: UpdateOrganizationBody = { name: "WWW.EVIL.COM deals" };
    const res = await app.request(`/api/organizations/${homeOrganizationId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    const json = (await res.json()) as ErrorResponse;
    expect(json.message).toBe(errors.INVALID_DATA);
    expect(json.details?.map((detail) => detail.message)).toContain("Cannot contain links");
  });

  it("returns 409 CONFLICT when the new slug is taken by another organization", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const target = await prisma.organization.create({
      data: {
        name: "Target",
        slug: `${slugPrefix}-target`,
        subscription: liveSubscription(),
        members: { create: { userId: ownerId, role: "owner" } },
      },
    });

    const res = await app.request(`/api/organizations/${target.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug: `${slugPrefix}-home` }),
    });

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.CONFLICT);
  });

  it("returns 409 CONFLICT when the new slug would shadow the pricing page", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const renamed = await prisma.organization.create({
      data: {
        name: "Renamed",
        slug: `${slugPrefix}-renamed`,
        subscription: liveSubscription(),
        members: { create: { userId: ownerId, role: "owner" } },
      },
    });

    const body: UpdateOrganizationBody = { slug: "pricing" };
    const res = await app.request(`/api/organizations/${renamed.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.CONFLICT);

    const row = await prisma.organization.findUnique({ where: { id: renamed.id } });
    expect(row?.slug).toBe(`${slugPrefix}-renamed`);
  });

  it("returns 403 FORBIDDEN when a non-owner member tries to update", async () => {
    mockGetSession.mockResolvedValue(authedSession(outsiderId, outsiderEmail));

    const shared = await prisma.organization.create({
      data: {
        name: "Shared",
        slug: `${slugPrefix}-shared`,
        members: {
          create: [
            { userId: ownerId, role: "owner" },
            { userId: outsiderId, role: "member" },
          ],
        },
        subscription: liveSubscription(),
      },
    });

    const res = await app.request(`/api/organizations/${shared.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Hacked" }),
    });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.FORBIDDEN);
  });

  it("returns 404 NOT_FOUND when the caller is not a member of the organization", async () => {
    mockGetSession.mockResolvedValue(authedSession(outsiderId, outsiderEmail));

    const res = await app.request(`/api/organizations/${homeOrganizationId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Nope" }),
    });

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.NOT_FOUND);
  });
});

describe("DELETE /api/organizations/:organizationId (integration)", () => {
  it("soft-deletes the organization and its memberships for the owner", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const organization = await prisma.organization.create({
      data: {
        name: "Disposable",
        slug: `${slugPrefix}-disposable`,
        members: { create: { userId: ownerId, role: "owner" } },
      },
    });

    const res = await app.request(`/api/organizations/${organization.id}`, { method: "DELETE" });
    expect(res.status).toBe(httpStatus.OK);
    expect((await res.json()) as SuccessResponse).toEqual({ success: true });

    const row = await prisma.organization.findUnique({ where: { id: organization.id } });
    expect(row?.deletedAt).not.toBeNull();

    const members = await prisma.organizationMember.findMany({
      where: { organizationId: organization.id },
    });
    expect(members).toHaveLength(0);
  });

  it("returns 409 CONFLICT when it is the acting user's last organization", async () => {
    const soloEmail = `organizations-solo-${randomUUID()}@example.com`;
    const solo = await prisma.user.create({
      data: { id: randomUUID(), email: soloEmail, name: "Solo", emailVerified: true },
    });
    const onlyOrganization = await prisma.organization.create({
      data: {
        name: "Only",
        slug: `${slugPrefix}-only`,
        subscription: liveSubscription(),
        members: { create: { userId: solo.id, role: "owner" } },
      },
    });

    try {
      mockGetSession.mockResolvedValue(authedSession(solo.id, soloEmail));

      const res = await app.request(`/api/organizations/${onlyOrganization.id}`, {
        method: "DELETE",
      });
      expect(res.status).toBe(httpStatus.CONFLICT);
      expect(((await res.json()) as ErrorResponse).message).toBe(errors.CONFLICT);
    } finally {
      await prisma.organization.deleteMany({ where: { members: { some: { userId: solo.id } } } });
      await prisma.user.delete({ where: { id: solo.id } });
    }
  });

  it("returns 403 FORBIDDEN when a non-owner member tries to delete", async () => {
    mockGetSession.mockResolvedValue(authedSession(outsiderId, outsiderEmail));

    const shared = await prisma.organization.create({
      data: {
        name: "SharedDelete",
        slug: `${slugPrefix}-shareddel`,
        members: {
          create: [
            { userId: ownerId, role: "owner" },
            { userId: outsiderId, role: "member" },
          ],
        },
        subscription: liveSubscription(),
      },
    });

    const res = await app.request(`/api/organizations/${shared.id}`, { method: "DELETE" });
    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.FORBIDDEN);
  });
});

describe("POST /api/organizations/:organizationId/seen (integration)", () => {
  it("records the organization as the acting user's last seen organization", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const organization = await prisma.organization.create({
      data: {
        name: "Seen",
        slug: `${slugPrefix}-seen`,
        subscription: liveSubscription(),
        members: { create: { userId: ownerId, role: "owner" } },
      },
    });

    const res = await app.request(`/api/organizations/${organization.id}/seen`, { method: "POST" });
    expect(res.status).toBe(httpStatus.OK);
    expect((await res.json()) as SuccessResponse).toEqual({ success: true });

    const user = await prisma.user.findUnique({ where: { id: ownerId } });
    expect(user?.lastOrganizationId).toBe(organization.id);
  });

  it("returns 404 NOT_FOUND when the caller is not a member of the organization", async () => {
    mockGetSession.mockResolvedValue(authedSession(outsiderId, outsiderEmail));

    const res = await app.request(`/api/organizations/${homeOrganizationId}/seen`, {
      method: "POST",
    });
    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.NOT_FOUND);
  });
});

describe("GET /api/organizations/last (integration)", () => {
  it("returns the user's last organization when it is set and they are still a member", async () => {
    const email = `organizations-last-set-${randomUUID()}@example.com`;
    const user = await prisma.user.create({
      data: { id: randomUUID(), email, name: "Last Set", emailVerified: true },
    });
    const older = await prisma.organization.create({
      data: {
        name: "Older",
        slug: `${slugPrefix}-last-older`,
        subscription: liveSubscription(),
        members: { create: { userId: user.id, role: "owner" } },
      },
    });
    await prisma.organization.create({
      data: {
        name: "Newer",
        slug: `${slugPrefix}-last-newer`,
        subscription: liveSubscription(),
        members: { create: { userId: user.id, role: "owner" } },
      },
    });
    await prisma.user.update({ where: { id: user.id }, data: { lastOrganizationId: older.id } });

    try {
      mockGetSession.mockResolvedValue(authedSession(user.id, email));

      const res = await app.request("/api/organizations/last");
      expect(res.status).toBe(httpStatus.OK);
      const json = (await res.json()) as LastOrganizationResponse;
      expect(json.success).toBe(true);
      expect(json.data.organization?.id).toBe(older.id);
      expect(json.data.organization?.viewerRole).toBe("owner");
    } finally {
      await prisma.user.update({ where: { id: user.id }, data: { lastOrganizationId: null } });
      await prisma.organization.deleteMany({ where: { members: { some: { userId: user.id } } } });
      await prisma.user.delete({ where: { id: user.id } });
    }
  });

  it("falls back to the newest organization when the user has no last organization", async () => {
    const email = `organizations-last-null-${randomUUID()}@example.com`;
    const user = await prisma.user.create({
      data: { id: randomUUID(), email, name: "Last Null", emailVerified: true },
    });
    await prisma.organization.create({
      data: {
        name: "Old",
        slug: `${slugPrefix}-newest-old`,
        subscription: liveSubscription(),
        members: { create: { userId: user.id, role: "owner" } },
      },
    });
    const newest = await prisma.organization.create({
      data: {
        name: "New",
        slug: `${slugPrefix}-newest-new`,
        subscription: liveSubscription(),
        members: { create: { userId: user.id, role: "owner" } },
      },
    });

    try {
      mockGetSession.mockResolvedValue(authedSession(user.id, email));

      const res = await app.request("/api/organizations/last");
      expect(res.status).toBe(httpStatus.OK);
      const json = (await res.json()) as LastOrganizationResponse;
      expect(json.data.organization?.id).toBe(newest.id);
    } finally {
      await prisma.organization.deleteMany({ where: { members: { some: { userId: user.id } } } });
      await prisma.user.delete({ where: { id: user.id } });
    }
  });

  it("falls back to the newest organization when the last organization is no longer accessible", async () => {
    const email = `organizations-last-gone-${randomUUID()}@example.com`;
    const user = await prisma.user.create({
      data: { id: randomUUID(), email, name: "Last Gone", emailVerified: true },
    });
    const fallback = await prisma.organization.create({
      data: {
        name: "Fallback",
        slug: `${slugPrefix}-gone-fallback`,
        subscription: liveSubscription(),
        members: { create: { userId: user.id, role: "owner" } },
      },
    });
    const gone = await prisma.organization.create({
      data: {
        name: "Gone",
        slug: `${slugPrefix}-gone-deleted`,
        deletedAt: new Date(),
        members: { create: { userId: user.id, role: "owner" } },
      },
    });
    await prisma.user.update({ where: { id: user.id }, data: { lastOrganizationId: gone.id } });

    try {
      mockGetSession.mockResolvedValue(authedSession(user.id, email));

      const res = await app.request("/api/organizations/last");
      expect(res.status).toBe(httpStatus.OK);
      const json = (await res.json()) as LastOrganizationResponse;
      expect(json.data.organization?.id).toBe(fallback.id);
    } finally {
      await prisma.user.update({ where: { id: user.id }, data: { lastOrganizationId: null } });
      await prisma.organization.deleteMany({ where: { members: { some: { userId: user.id } } } });
      await prisma.user.delete({ where: { id: user.id } });
    }
  });

  it("returns a null organization when the user belongs to no organization", async () => {
    const email = `organizations-last-none-${randomUUID()}@example.com`;
    const user = await prisma.user.create({
      data: { id: randomUUID(), email, name: "Last None", emailVerified: true },
    });

    try {
      mockGetSession.mockResolvedValue(authedSession(user.id, email));

      const res = await app.request("/api/organizations/last");
      expect(res.status).toBe(httpStatus.OK);
      const json = (await res.json()) as LastOrganizationResponse;
      expect(json.data.organization).toBeNull();
    } finally {
      await prisma.user.delete({ where: { id: user.id } });
    }
  });
});

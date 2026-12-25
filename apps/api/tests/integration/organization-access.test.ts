import { errors, httpStatus, time } from "@huglead/shared/constants";
import { ErrorResponseSchema } from "@huglead/shared/dtos";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { settleBackgroundWork } from "../helpers/cloudflare-workers.js";
import {
  documentedRoutes,
  requestFor,
  type ServedRoute,
  urlFor,
} from "../helpers/openapi-requests.js";
import { sessionClient, type SessionTestUser } from "../helpers/session-client.js";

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
const { seedLead } = await import("../helpers/engine-leads.js");
const { removeSeededOrganizations, seedPaidOrganization } =
  await import("../helpers/organization-roster.js");

const web = sessionClient(app, mockGetSession);

const ORGANIZATION_PATH = "/api/organizations/{organizationId}";

type Role = "admin" | "member" | "owner";

const LEAST_ROLE: Readonly<Record<string, Role>> = {
  [`DELETE ${ORGANIZATION_PATH}`]: "owner",
  [`DELETE ${ORGANIZATION_PATH}/invites/{inviteId}`]: "admin",
  [`DELETE ${ORGANIZATION_PATH}/leads/{leadId}/rejection`]: "member",
  [`DELETE ${ORGANIZATION_PATH}/leads/{leadId}/sent`]: "member",
  [`DELETE ${ORGANIZATION_PATH}/logo`]: "admin",
  [`DELETE ${ORGANIZATION_PATH}/members/{userId}`]: "admin",
  [`DELETE ${ORGANIZATION_PATH}/subscription`]: "owner",
  [`DELETE ${ORGANIZATION_PATH}/subscription/pending`]: "owner",
  [`GET ${ORGANIZATION_PATH}/billing`]: "admin",
  [`GET ${ORGANIZATION_PATH}/companies`]: "admin",
  [`GET ${ORGANIZATION_PATH}/leads`]: "member",
  [`GET ${ORGANIZATION_PATH}/leads/count`]: "member",
  [`GET ${ORGANIZATION_PATH}/leads/{leadId}`]: "member",
  [`GET ${ORGANIZATION_PATH}/members`]: "member",
  [`GET ${ORGANIZATION_PATH}/messages`]: "member",
  [`GET ${ORGANIZATION_PATH}/preview`]: "owner",
  [`GET ${ORGANIZATION_PATH}/product`]: "member",
  [`GET ${ORGANIZATION_PATH}/subscription`]: "admin",
  [`PATCH ${ORGANIZATION_PATH}`]: "admin",
  [`PATCH ${ORGANIZATION_PATH}/members/{userId}`]: "admin",
  [`PATCH ${ORGANIZATION_PATH}/product`]: "admin",
  [`POST ${ORGANIZATION_PATH}/invites`]: "admin",
  [`POST ${ORGANIZATION_PATH}/invites/{inviteId}/resend`]: "admin",
  [`POST ${ORGANIZATION_PATH}/leave`]: "member",
  [`POST ${ORGANIZATION_PATH}/logo`]: "admin",
  [`POST ${ORGANIZATION_PATH}/logo/presign`]: "admin",
  [`POST ${ORGANIZATION_PATH}/messages/preview`]: "admin",
  [`POST ${ORGANIZATION_PATH}/preview`]: "owner",
  [`POST ${ORGANIZATION_PATH}/product/analysis`]: "owner",
  [`POST ${ORGANIZATION_PATH}/product/customer`]: "owner",
  [`POST ${ORGANIZATION_PATH}/product/keyword-suggestions`]: "admin",
  [`POST ${ORGANIZATION_PATH}/product/manual`]: "owner",
  [`POST ${ORGANIZATION_PATH}/product/profile-draft`]: "admin",
  [`POST ${ORGANIZATION_PATH}/product/targeting-draft`]: "admin",
  [`POST ${ORGANIZATION_PATH}/seen`]: "member",
  [`POST ${ORGANIZATION_PATH}/subscription/checkout`]: "owner",
  [`POST ${ORGANIZATION_PATH}/subscription/payment-method`]: "owner",
  [`PUT ${ORGANIZATION_PATH}/billing/address`]: "admin",
  [`PUT ${ORGANIZATION_PATH}/leads/{leadId}/rejection`]: "member",
  [`PUT ${ORGANIZATION_PATH}/leads/{leadId}/sent`]: "member",
  [`PUT ${ORGANIZATION_PATH}/messages`]: "admin",
  [`PUT ${ORGANIZATION_PATH}/onboarding-step`]: "owner",
};

const organizationRoutes = [...documentedRoutes(app)]
  .filter(([, { path }]) => path.includes("{organizationId}"))
  .map(([key, definition]) => {
    const { method, path } = definition;
    const route = { method: method.toUpperCase(), path, request: requestFor(definition) };

    return [key, route, LEAST_ROLE[key]] as const;
  });

const recordRoutes = organizationRoutes.filter(
  ([, { request }]) => Object.keys(request.params).length > 1,
);

async function seedTarget() {
  const { admin, member, organizationId, owner } = await seedPaidOrganization();
  const product = await prisma.product.create({
    data: {
      organizationId,
      url: `https://${organizationId}.example`,
      name: "Acme",
      status: "ready",
      competitors: [],
      painPoints: [],
      exclusions: [],
    },
  });
  const [{ id: leadId }, { id: inviteId }] = await Promise.all([
    seedLead(product, { signal: null }),
    prisma.organizationInvite.create({
      data: {
        organizationId,
        email: `${randomUUID()}@example.com`,
        role: "member",
        token: randomUUID(),
        invitedById: owner.id,
        lastSentAt: new Date(Date.now() - time.ONE_DAY),
        expiresAt: new Date(Date.now() + time.ONE_DAY),
      },
    }),
  ]);

  return { admin, ids: { inviteId, leadId, organizationId, userId: admin.id }, member, owner };
}

async function seedStranger(): Promise<SessionTestUser> {
  const { owner } = await seedPaidOrganization();
  await prisma.user.update({
    where: { id: owner.id },
    data: { paddleCustomerId: `ctm_${owner.id}` },
  });

  return owner;
}

type TargetIds = Awaited<ReturnType<typeof seedTarget>>["ids"];

async function call(
  user: SessionTestUser,
  ids: TargetIds,
  route: ServedRoute,
): Promise<{ message: string | undefined; status: number }> {
  const url = urlFor(route, ids).slice("/api".length);
  const res = await web(user, route.method, url, route.request.body);
  const body = ErrorResponseSchema.safeParse(await res.json());

  return { message: body.data?.message, status: res.status };
}

async function stored({ organizationId }: TargetIds) {
  return prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
    include: {
      billingAddress: true,
      invites: true,
      leadEvents: true,
      leads: true,
      members: { orderBy: { userId: "asc" } },
      product: true,
      subscription: true,
    },
  });
}

const NOT_FOUND = { message: errors.NOT_FOUND, status: httpStatus.NOT_FOUND };
const FORBIDDEN = { message: errors.FORBIDDEN, status: httpStatus.FORBIDDEN };

afterEach(async () => {
  await settleBackgroundWork();
  await removeSeededOrganizations();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("who may call the routes of an organization (integration)", () => {
  it("knows the least role for exactly the organization routes of the OpenAPI document", () => {
    expect(organizationRoutes.map(([key]) => key).toSorted()).toEqual(
      Object.keys(LEAST_ROLE).toSorted(),
    );
  });

  it.each(recordRoutes)(
    "answers %s to the owner, who reaches the seeded record",
    async (_key, route) => {
      const { ids, owner } = await seedTarget();

      await expect(call(owner, ids, route)).resolves.toMatchObject({ status: httpStatus.OK });
    },
  );

  it.each(organizationRoutes)(
    "answers %s with 404 to a signed-in stranger, and changes nothing",
    async (_key, route) => {
      const [{ ids }, stranger] = await Promise.all([seedTarget(), seedStranger()]);
      const before = await stored(ids);

      await expect(call(stranger, ids, route)).resolves.toEqual(NOT_FOUND);
      await expect(stored(ids)).resolves.toEqual(before);
    },
  );

  it.each(organizationRoutes.filter(([, , leastRole]) => leastRole !== "member"))(
    "answers %s with 403 to a member of a paying organization, and changes nothing",
    async (_key, route) => {
      const { ids, member } = await seedTarget();
      const before = await stored(ids);

      await expect(call(member, ids, route)).resolves.toEqual(FORBIDDEN);
      await expect(stored(ids)).resolves.toEqual(before);
    },
  );

  it.each(organizationRoutes.filter(([, , leastRole]) => leastRole === "owner"))(
    "answers %s with 403 to an admin of a paying organization, and changes nothing",
    async (_key, route) => {
      const { admin, ids } = await seedTarget();
      const before = await stored(ids);

      await expect(call(admin, ids, route)).resolves.toEqual(FORBIDDEN);
      await expect(stored(ids)).resolves.toEqual(before);
    },
  );
});

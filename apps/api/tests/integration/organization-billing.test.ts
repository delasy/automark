import { errors, httpStatus } from "@huglead/shared/constants";
import type { BillingAddressResponse, BillingResponse, ErrorResponse } from "@huglead/shared/dtos";
import type { UpdateBillingAddressBody } from "@huglead/shared/validators";
import { randomUUID } from "node:crypto";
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

interface PaddleSdkMock {
  customers: { create: ReturnType<typeof vi.fn> };
  addresses: { create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
  paymentMethods: { list: ReturnType<typeof vi.fn>; delete: ReturnType<typeof vi.fn> };
}

const { paddleSdk } = vi.hoisted(() => ({
  paddleSdk: {
    customers: { create: vi.fn() },
    addresses: { create: vi.fn(), update: vi.fn() },
    paymentMethods: { list: vi.fn(), delete: vi.fn() },
  } satisfies PaddleSdkMock,
}));

vi.mock("@paddle/paddle-node-sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@paddle/paddle-node-sdk")>();
  return {
    ...actual,
    Paddle: class {
      public customers = paddleSdk.customers;
      public addresses = paddleSdk.addresses;
      public paymentMethods = paddleSdk.paymentMethods;
    },
  };
});

const { app } = await import("../../src/app.js");
const { prisma } = await import("@huglead/db");

const ownerEmail = `bill-owner-${randomUUID()}@example.com`;
const adminEmail = `bill-admin-${randomUUID()}@example.com`;
const memberEmail = `bill-member-${randomUUID()}@example.com`;
const outsiderEmail = `bill-outsider-${randomUUID()}@example.com`;
const slugPrefix = `b${randomUUID().slice(0, 6)}`;

let ownerId: string;
let adminId: string;
let memberId: string;
let outsiderId: string;
let organizationId: string;

function authedSession(id: string, email: string) {
  return {
    user: {
      id,
      email,
      name: "Billing Integration",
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

const dummyAddress = {
  name: "Placeholder",
  country: "US",
  line1: "1 Placeholder Way",
  city: "Placeholder City",
  postalCode: "00000",
};

beforeAll(async () => {
  const owner = await prisma.user.create({
    data: { id: randomUUID(), email: ownerEmail, name: "Owner", emailVerified: true },
  });
  ownerId = owner.id;
  const admin = await prisma.user.create({
    data: { id: randomUUID(), email: adminEmail, name: "Admin", emailVerified: true },
  });
  adminId = admin.id;
  const member = await prisma.user.create({
    data: { id: randomUUID(), email: memberEmail, name: "Member", emailVerified: true },
  });
  memberId = member.id;
  const outsider = await prisma.user.create({
    data: { id: randomUUID(), email: outsiderEmail, name: "Outsider", emailVerified: true },
  });
  outsiderId = outsider.id;

  const organization = await prisma.organization.create({
    data: {
      name: "Billing Organization",
      slug: `${slugPrefix}-organization`,
      subscription: {
        create: {
          plan: "organization",
          paddleSubscriptionId: `sub-${randomUUID()}`,
          status: "active",
        },
      },
      members: {
        create: [
          { userId: ownerId, role: "owner" },
          { userId: adminId, role: "admin" },
          { userId: memberId, role: "member" },
        ],
      },
      billingAddress: { create: dummyAddress },
    },
  });
  organizationId = organization.id;
});

afterAll(async () => {
  const userIds = [ownerId, adminId, memberId, outsiderId];
  await prisma.billingAddress.deleteMany({ where: { organizationId } });
  await prisma.organizationSubscription.deleteMany({ where: { organizationId } });
  await prisma.organizationMember.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.organization.deleteMany({ where: { id: organizationId } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

beforeEach(async () => {
  mockGetSession.mockReset();
  vi.clearAllMocks();
  await prisma.billingAddress.update({
    where: { organizationId },
    data: { ...dummyAddress, line2: null, state: null },
  });
});

describe("GET /api/organizations/:organizationId/billing (integration)", () => {
  it("returns the backfilled address for the owner", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/organizations/${organizationId}/billing`);

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as BillingResponse;
    expect(json.success).toBe(true);
    expect(json.data.address?.country).toBe("US");
  });

  it("allows an admin to read the billing address", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));

    const res = await app.request(`/api/organizations/${organizationId}/billing`);

    expect(res.status).toBe(httpStatus.OK);
  });

  it("returns 403 FORBIDDEN for a plain member", async () => {
    mockGetSession.mockResolvedValue(authedSession(memberId, memberEmail));

    const res = await app.request(`/api/organizations/${organizationId}/billing`);

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.FORBIDDEN);
  });

  it("returns 404 NOT_FOUND when the caller is not an organization member", async () => {
    mockGetSession.mockResolvedValue(authedSession(outsiderId, outsiderEmail));

    const res = await app.request(`/api/organizations/${organizationId}/billing`);

    expect(res.status).toBe(httpStatus.NOT_FOUND);
  });
});

describe("PUT /api/organizations/:organizationId/billing/address (integration)", () => {
  it("overwrites the address and persists it locally without touching Paddle", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const body: UpdateBillingAddressBody = {
      name: "Huglead Inc",
      country: "us",
      line1: "1 Market St",
      line2: "Suite 5",
      city: "San Francisco",
      state: "CA",
      postalCode: "94105",
    };
    const res = await app.request(`/api/organizations/${organizationId}/billing/address`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as BillingAddressResponse;
    expect(json.data.name).toBe("Huglead Inc");
    expect(json.data.country).toBe("US");
    expect(json.data.line2).toBe("Suite 5");

    expect(paddleSdk.customers.create).not.toHaveBeenCalled();
    expect(paddleSdk.addresses.create).not.toHaveBeenCalled();
    expect(paddleSdk.addresses.update).not.toHaveBeenCalled();

    const row = await prisma.billingAddress.findUnique({ where: { organizationId } });
    expect(row?.line1).toBe("1 Market St");
    expect(row?.city).toBe("San Francisco");
  });

  it("returns 400 INVALID_DATA for a non-ISO country code", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/organizations/${organizationId}/billing/address`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...dummyAddress, country: "USA", line2: null, state: null }),
    });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(paddleSdk.customers.create).not.toHaveBeenCalled();
  });

  it("returns 400 INVALID_DATA when line1 is empty", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/organizations/${organizationId}/billing/address`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...dummyAddress, line1: "", line2: null, state: null }),
    });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
  });

  it("returns 400 INVALID_DATA when the billing name contains a link", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const body: UpdateBillingAddressBody = {
      ...dummyAddress,
      name: "Pay at evil.com",
      line2: null,
      state: null,
    };
    const res = await app.request(`/api/organizations/${organizationId}/billing/address`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    const json = (await res.json()) as ErrorResponse;
    expect(json.message).toBe(errors.INVALID_DATA);
    expect(json.details?.map((detail) => detail.message)).toContain("Cannot contain links");
    expect(paddleSdk.customers.create).not.toHaveBeenCalled();
  });

  it("returns 400 INVALID_DATA when the billing name contains angle brackets", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const body: UpdateBillingAddressBody = {
      ...dummyAddress,
      name: "<Huglead Inc>",
      line2: null,
      state: null,
    };
    const res = await app.request(`/api/organizations/${organizationId}/billing/address`, {
      method: "PUT",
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

  it("returns 403 FORBIDDEN for a plain member", async () => {
    mockGetSession.mockResolvedValue(authedSession(memberId, memberEmail));

    const res = await app.request(`/api/organizations/${organizationId}/billing/address`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...dummyAddress, line2: null, state: null }),
    });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(paddleSdk.customers.create).not.toHaveBeenCalled();
  });
});

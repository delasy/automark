import {
  CREDENTIAL_PROVIDER_ID,
  e2e,
  GOOGLE_PROVIDER_ID,
  httpStatus,
} from "@huglead/shared/constants";
import { SuccessResponseSchema } from "@huglead/shared/dtos";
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

const { app } = await import("../../src/app.js");
const { prisma } = await import("@huglead/db");

const GOOGLE_ACCOUNT_PATH = "/api/e2e/users/me/google-account";
const PASSWORD_PATH = "/api/e2e/users/me/password";
const FIXTURE_HEADERS = {
  [e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER]: e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE,
};
const callerEmail = `account-e2e-caller-${randomUUID()}@example.com`;

const NO_TOKENS = {
  accessToken: null,
  refreshToken: null,
  idToken: null,
  accessTokenExpiresAt: null,
  refreshTokenExpiresAt: null,
};

let callerId: string;
let bystanderId: string;

function authedSession() {
  return {
    user: {
      id: callerId,
      email: callerEmail,
      name: "Account E2E Integration",
      emailVerified: true,
      createdAt: new Date("2026-04-01T00:00:00.000Z"),
      updatedAt: new Date("2026-04-01T00:00:00.000Z"),
      image: null,
    },
    session: { id: "s_1", userId: callerId, expiresAt: new Date("2099-01-01T00:00:00.000Z") },
  };
}

async function seedAccount(userId: string, providerId: string): Promise<void> {
  await prisma.account.create({
    data: {
      id: randomUUID(),
      accountId: `${providerId}-${randomUUID()}`,
      providerId,
      userId,
      accessToken: providerId === GOOGLE_PROVIDER_ID ? "google-access-token" : null,
      password: providerId === CREDENTIAL_PROVIDER_ID ? "hashed-password" : null,
    },
  });
}

async function readProviders(userId: string): Promise<string[]> {
  const rows = await prisma.account.findMany({ where: { userId }, orderBy: { providerId: "asc" } });
  return rows.map((row) => row.providerId);
}

async function call(method: "PUT" | "DELETE", path: string): Promise<void> {
  const res = await app.request(path, { method, headers: FIXTURE_HEADERS });

  expect(res.status).toBe(httpStatus.OK);
  expect(SuccessResponseSchema.parse(await res.json())).toEqual({ success: true });
}

beforeAll(async () => {
  const caller = await prisma.user.create({
    data: { id: randomUUID(), email: callerEmail, name: "Caller", emailVerified: true },
  });
  callerId = caller.id;
  const bystander = await prisma.user.create({
    data: {
      id: randomUUID(),
      email: `account-e2e-bystander-${randomUUID()}@example.com`,
      name: "Bystander",
      emailVerified: true,
    },
  });
  bystanderId = bystander.id;
  await seedAccount(bystanderId, CREDENTIAL_PROVIDER_ID);
  await seedAccount(bystanderId, GOOGLE_PROVIDER_ID);
});

afterAll(async () => {
  await prisma.account.deleteMany({ where: { userId: { in: [callerId, bystanderId] } } });
  await prisma.user.deleteMany({ where: { id: { in: [callerId, bystanderId] } } });
  await prisma.$disconnect();
});

beforeEach(async () => {
  mockGetSession.mockReset();
  mockGetSession.mockResolvedValue(authedSession());
  await prisma.account.deleteMany({ where: { userId: callerId } });
  await seedAccount(callerId, CREDENTIAL_PROVIDER_ID);
});

describe("PUT /api/e2e/users/me/google-account (integration)", () => {
  it("links a Google account with no tokens to the caller and keeps the password", async () => {
    await call("PUT", GOOGLE_ACCOUNT_PATH);

    const google = await prisma.account.findMany({
      where: { userId: callerId, providerId: GOOGLE_PROVIDER_ID },
    });
    expect(google).toEqual([
      expect.objectContaining({ accountId: `e2e-google-${callerId}`, ...NO_TOKENS }),
    ]);
    await expect(readProviders(callerId)).resolves.toEqual([
      CREDENTIAL_PROVIDER_ID,
      GOOGLE_PROVIDER_ID,
    ]);
  });
});

describe("DELETE /api/e2e/users/me/password (integration)", () => {
  it("drops only the caller's password, keeping their Google account and others' rows", async () => {
    await call("PUT", GOOGLE_ACCOUNT_PATH);

    await call("DELETE", PASSWORD_PATH);

    await expect(readProviders(callerId)).resolves.toEqual([GOOGLE_PROVIDER_ID]);
    await expect(readProviders(bystanderId)).resolves.toEqual([
      CREDENTIAL_PROVIDER_ID,
      GOOGLE_PROVIDER_ID,
    ]);
  });
});

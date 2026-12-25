import { e2e, errors, httpStatus } from "@huglead/shared/constants";
import { ErrorResponseSchema, SuccessResponseSchema } from "@huglead/shared/dtos";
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

const UNVERIFIED_PATH = "/api/e2e/users/me/email-unverified";
const FIXTURE_HEADERS = {
  [e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER]: e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE,
};
const callerEmail = `email-e2e-caller-${randomUUID()}@example.com`;

let callerId: string;

function authedSession() {
  return {
    user: {
      id: callerId,
      email: callerEmail,
      name: "Email E2E Integration",
      emailVerified: true,
      createdAt: new Date("2026-04-01T00:00:00.000Z"),
      updatedAt: new Date("2026-04-01T00:00:00.000Z"),
      image: null,
    },
    session: {
      id: "s_1",
      userId: callerId,
      expiresAt: new Date("2099-01-01T00:00:00.000Z"),
    },
  };
}

async function readEmailVerified(): Promise<boolean | undefined> {
  const user = await prisma.user.findUnique({ where: { id: callerId } });
  return user?.emailVerified;
}

beforeAll(async () => {
  const caller = await prisma.user.create({
    data: { id: randomUUID(), email: callerEmail, name: "Caller", emailVerified: true },
  });
  callerId = caller.id;
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: callerId } });
  await prisma.$disconnect();
});

beforeEach(async () => {
  mockGetSession.mockReset();
  mockGetSession.mockResolvedValue(authedSession());
  await prisma.user.update({ where: { id: callerId }, data: { emailVerified: true } });
});

describe("POST /api/e2e/users/me/email-unverified (integration)", () => {
  it("marks the caller's email unverified", async () => {
    const res = await app.request(UNVERIFIED_PATH, { method: "POST", headers: FIXTURE_HEADERS });

    expect(res.status).toBe(httpStatus.OK);
    expect(SuccessResponseSchema.parse(await res.json())).toEqual({ success: true });
    await expect(readEmailVerified()).resolves.toBe(false);
  });

  it("answers 403 and leaves the email verified without the fixture header", async () => {
    const res = await app.request(UNVERIFIED_PATH, { method: "POST" });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(ErrorResponseSchema.parse(await res.json())).toEqual({
      success: false,
      message: errors.FORBIDDEN,
    });
    await expect(readEmailVerified()).resolves.toBe(true);
  });
});

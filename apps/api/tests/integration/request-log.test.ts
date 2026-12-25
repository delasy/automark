import { httpStatus } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { settleBackgroundWork } from "../helpers/cloudflare-workers.js";
import { captureConsoleLines, loggedLines, type LoggedLine } from "../helpers/console-lines.js";
import { sessionClient, type SessionTestUser } from "../helpers/session-client.js";

const { mockGetSession, ALLOWED_ORIGIN } = vi.hoisted(() => {
  const ALLOWED_ORIGIN = "https://app.request-log-integration.test";
  vi.stubEnv("CORS_ORIGIN", ALLOWED_ORIGIN);

  return { mockGetSession: vi.fn<() => Promise<unknown>>(), ALLOWED_ORIGIN };
});

vi.mock("../../src/lib/auth.js", () => ({
  auth: {
    api: { getSession: async () => ({ headers: new Headers(), response: await mockGetSession() }) },
    handler: vi.fn(),
  },
}));

const { app } = await import("../../src/app.js");
const { prisma } = await import("@huglead/db");
const web = sessionClient(app, mockGetSession);

let owner: SessionTestUser;
let organizationId: string;

interface Logged {
  res: Response;
  lines: string[];
  requestLines: LoggedLine[];
}

async function logged(send: () => Response | Promise<Response>): Promise<Logged> {
  let res = new Response();
  const lines = await captureConsoleLines(async () => {
    res = await send();
  });

  return { res, lines, requestLines: loggedLines(lines, "request") };
}

beforeAll(async () => {
  const email = `request-log-${randomUUID()}@example.com`;
  const user = await prisma.user.create({
    data: { id: randomUUID(), email, name: "Request Log", emailVerified: true },
  });
  owner = { id: user.id, email };

  const organization = await prisma.organization.create({
    data: {
      name: "Request log organization",
      slug: `rl${randomUUID().slice(0, 8)}`,
      subscription: {
        create: {
          plan: "organization",
          status: "active",
          paddleSubscriptionId: `sub_rl_${randomUUID()}`,
        },
      },
      members: { create: [{ userId: owner.id, role: "owner" }] },
    },
  });
  organizationId = organization.id;
});

afterAll(async () => {
  await settleBackgroundWork();
  await prisma.organization.deleteMany({ where: { id: organizationId } });
  await prisma.user.deleteMany({ where: { id: owner.id } });
  await prisma.$disconnect();
  vi.unstubAllEnvs();
});

describe("the api request line (integration)", () => {
  it("writes exactly one request line for a request, keyed by the X-Request-Id it answers with", async () => {
    const { res, lines, requestLines } = await logged(() => app.request("/api/ready?probe=1"));

    expect(res.status).toBe(httpStatus.OK);
    expect(requestLines).toEqual([
      {
        message: "request",
        requestId: res.headers.get("X-Request-Id"),
        method: "GET",
        path: "/api/ready",
        status: httpStatus.OK,
        ms: expect.any(Number),
      },
    ]);
    expect(z.uuid().safeParse(res.headers.get("X-Request-Id")).success).toBe(true);
    expect(lines.filter((line) => line.startsWith("<-- ") || line.startsWith("--> "))).toEqual([]);
  });

  it("logs a signed-in web request's user id, never the email", async () => {
    const { res, lines, requestLines } = await logged(() => web(owner, "GET", "/organizations"));

    expect(res.status).toBe(httpStatus.OK);
    expect(requestLines).toEqual([
      expect.objectContaining({
        requestId: res.headers.get("X-Request-Id"),
        path: "/api/organizations",
        status: httpStatus.OK,
        userId: owner.id,
      }),
    ]);
    expect(requestLines[0]).not.toHaveProperty("error");
    expect(lines.join("\n")).not.toContain(owner.email);
  });
});

describe("CORS and the request id (integration)", () => {
  it("exposes X-Request-Id to the web app on a CORS response", async () => {
    const res = await app.request("/api/ready", { headers: { Origin: ALLOWED_ORIGIN } });

    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(ALLOWED_ORIGIN);
    expect(
      (res.headers.get("Access-Control-Expose-Headers") ?? "")
        .split(",")
        .map((name) => name.trim().toLowerCase()),
    ).toContain("x-request-id");
  });
});

describe("flow ids on the request line (integration)", () => {
  it("logs the organization on an organization plan read", async () => {
    const { res, requestLines } = await logged(() =>
      web(owner, "GET", `/organizations/${organizationId}/subscription`),
    );

    expect(res.status).toBe(httpStatus.OK);
    expect(requestLines).toEqual([
      expect.objectContaining({ requestId: res.headers.get("X-Request-Id"), organizationId }),
    ]);
  });

  it("logs the organization on an organization billing read", async () => {
    const { res, requestLines } = await logged(() =>
      web(owner, "GET", `/organizations/${organizationId}/billing`),
    );

    expect(requestLines).toEqual([
      expect.objectContaining({
        requestId: res.headers.get("X-Request-Id"),
        status: res.status,
        organizationId,
      }),
    ]);
  });
});

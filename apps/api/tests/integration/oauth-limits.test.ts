import { httpStatus, time } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimitFakes } from "../helpers/cloudflare-workers.js";
import { mcpTestClient } from "../helpers/mcp-client.js";

vi.mock("../../src/env.js", async (importOriginal) => {
  const { env } = await importOriginal<typeof import("../../src/env.js")>();
  return { env: { ...env, E2E: false } };
});

const { app } = await import("../../src/app.js");
const { auth } = await import("../../src/lib/auth.js");
const { env } = await import("../../src/env.js");
const { prisma } = await import("@huglead/db");

const ADDRESS = { "CF-Connecting-IP": "203.0.113.7" };
const MCP_ADDRESS = `${env.BASE_URL}/mcp`;
const TEST_EMAIL_DOMAIN = "@oauth-limits.test";

async function refusals(count: number, path: string, body: URLSearchParams | string) {
  const statuses: number[] = [];

  for (let sent = 0; sent < count; sent += 1) {
    const res = await app.request(path, {
      method: "POST",
      headers: {
        ...ADDRESS,
        ...(typeof body === "string" ? { "content-type": "application/json" } : {}),
      },
      body,
    });
    statuses.push(res.status);
  }

  return statuses.map((status) => status === httpStatus.TOO_MANY_REQUESTS);
}

async function newPersonHeaders(): Promise<Record<string, string>> {
  const id = randomUUID();
  const now = new Date();
  await prisma.user.create({
    data: { id, name: "Limited", email: `${id}${TEST_EMAIL_DOMAIN}`, emailVerified: true },
  });
  await prisma.oauthClient.create({
    data: {
      id,
      clientId: id,
      redirectUris: "[]",
      consents: { create: { id, userId: id, scopes: "[]", createdAt: now, updatedAt: now } },
    },
  });
  const { token } = await auth.api.signJWT({
    body: {
      payload: {
        iss: `${env.BASE_URL}/api/auth`,
        aud: MCP_ADDRESS,
        azp: id,
        sub: id,
        iat: Math.floor(now.getTime() / time.ONE_SECOND),
      },
    },
  });

  return { ...ADDRESS, authorization: `Bearer ${token}` };
}

beforeEach(() => {
  resetRateLimitFakes();
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { endsWith: TEST_EMAIL_DOMAIN } } });
  await prisma.oauthClient.deleteMany({});
  await prisma.$disconnect();
});

describe("limits on the machine routes (integration)", () => {
  it("answers 120 token calls from one address in 10 seconds and refuses the next", async () => {
    const refused = await refusals(
      121,
      "/api/auth/oauth2/token",
      new URLSearchParams({ grant_type: "refresh_token", client_id: "nobody", refresh_token: "x" }),
    );

    expect(refused.indexOf(true)).toBe(120);
  });

  it("answers 30 registrations from one address in a minute and refuses the next", async () => {
    const refused = await refusals(31, "/api/auth/oauth2/register", JSON.stringify({}));

    expect(refused.indexOf(true)).toBe(30);
  });

  it("answers one person 60 times a minute at the MCP address, and still answers another", async () => {
    const mcp = mcpTestClient({ app, address: MCP_ADDRESS });
    const [busy, other] = [await newPersonHeaders(), await newPersonHeaders()];
    const statuses: number[] = [];

    for (let sent = 0; sent < 60; sent += 1) {
      statuses.push((await mcp.listTools(busy)).status);
    }

    const refused = await mcp.listTools(busy);

    expect(new Set(statuses)).toEqual(new Set([httpStatus.OK]));
    expect(refused.status).toBe(httpStatus.TOO_MANY_REQUESTS);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await mcp.listTools(other)).status).toBe(httpStatus.OK);
  });
});

import { httpStatus } from "@huglead/shared/constants";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimitFakes } from "../helpers/cloudflare-workers.js";

vi.mock("../../src/env.js", async (importOriginal) => {
  const { env } = await importOriginal<typeof import("../../src/env.js")>();
  return { env: { ...env, E2E: false } };
});

const { app } = await import("../../src/app.js");
const { prisma } = await import("@huglead/db");

const ADDRESS = { "CF-Connecting-IP": "203.0.113.7" };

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

beforeEach(() => {
  resetRateLimitFakes();
});

afterAll(async () => {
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
});

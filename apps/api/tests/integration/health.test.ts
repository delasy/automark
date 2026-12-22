import { httpStatus } from "@automark/shared/constants";
import { afterAll, describe, expect, it } from "vitest";

const { app } = await import("../../src/app.js");
const { prisma } = await import("@automark/db");
const { env } = await import("../../src/env.js");

const [webOrigin = env.APP_URL] = env.CORS_ORIGIN;

afterAll(async () => {
  await prisma.$disconnect();
});

describe("health routes (integration)", () => {
  it("GET /api/health returns 200 with database:true when the DB is reachable", async () => {
    const res = await app.request("/api/health");
    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ success: true, data: { database: true } });
  });

  it("GET /api/ready returns 200 with success", async () => {
    const res = await app.request("/api/ready");
    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ success: true });
  });

  it("GET /api/ping answers the web origin's probe with an uncached, empty 204", async () => {
    const res = await app.request("/api/ping", { headers: { Origin: webOrigin } });

    expect(res.status).toBe(httpStatus.NO_CONTENT);
    expect(await res.text()).toBe("");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("access-control-allow-origin")).toBe(webOrigin);
  });
});

describe("GET /robots.txt (integration)", () => {
  it("disallows every crawler", async () => {
    const res = await app.request("/robots.txt");

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.text()).toBe("User-agent: *\nDisallow: /\n");
  });
});

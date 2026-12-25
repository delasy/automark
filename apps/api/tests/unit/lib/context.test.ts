import { e2e, errors, httpStatus } from "@huglead/shared/constants";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { describe, expect, it } from "vitest";
import * as z from "zod";
import {
  requireE2eFixtureAccess,
  requireInviteIdParam,
  requireJsonBody,
  requireOrganizationIdParam,
  requireUser,
} from "../../../src/lib/context.js";
import type { AppEnv } from "../../../src/lib/factory.js";

const NamedBodySchema = z.object({ name: z.string().trim().min(1) });

type NamedBody = z.input<typeof NamedBodySchema>;

function makeApp(user: AppEnv["Variables"]["user"]): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use("*", async (c, next) => {
    c.set("user", user);
    c.set("session", null);
    await next();
  });

  app.get("/", (c) => {
    const got = requireUser(c);
    return c.json({ id: got.id });
  });

  app.get("/e2e", (c) => {
    requireE2eFixtureAccess(c);
    return c.json({ ok: true });
  });

  app.get("/organizations/:organizationId", (c) => {
    const organizationId = requireOrganizationIdParam(c);
    return c.json({ organizationId });
  });

  app.get("/invites/:inviteId", (c) => {
    const inviteId = requireInviteIdParam(c);
    return c.json({ inviteId });
  });

  app.get("/invites", (c) => {
    const inviteId = requireInviteIdParam(c);
    return c.json({ inviteId });
  });

  app.post("/bodies", async (c) => {
    const body = await requireJsonBody(c, NamedBodySchema);
    return c.json(body);
  });

  app.onError((err, c) => {
    if (err instanceof HTTPException) {
      return c.json({ status: err.status, message: err.message }, err.status);
    }

    return c.json({ message: "unknown" }, httpStatus.INTERNAL_SERVER_ERROR);
  });

  return app;
}

describe("requireUser", () => {
  it("returns the user when present", async () => {
    const app = makeApp({
      id: "u1",
      email: "a@b.c",
      name: "Alice",
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      image: null,
    });

    const res = await app.request("/");
    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ id: "u1" });
  });

  it("throws a 401 UNAUTHORIZED HTTPException when user is null", async () => {
    const app = makeApp(null);
    const res = await app.request("/");

    expect(res.status).toBe(httpStatus.UNAUTHORIZED);
    expect(await res.json()).toEqual({
      status: httpStatus.UNAUTHORIZED,
      message: errors.UNAUTHORIZED,
    });
  });

  it("throws a 403 FORBIDDEN HTTPException when the user's email is not verified", async () => {
    const app = makeApp({
      id: "u1",
      email: "a@b.c",
      name: "Alice",
      emailVerified: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      image: null,
    });

    const res = await app.request("/");

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(await res.json()).toEqual({ status: httpStatus.FORBIDDEN, message: errors.FORBIDDEN });
  });
});

describe("requireE2eFixtureAccess", () => {
  it("lets a request with the fixture header through", async () => {
    const res = await makeApp(null).request("/e2e", {
      headers: { [e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER]: e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE },
    });

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("throws a 403 FORBIDDEN HTTPException without the fixture header", async () => {
    const res = await makeApp(null).request("/e2e");

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(await res.json()).toEqual({ status: httpStatus.FORBIDDEN, message: errors.FORBIDDEN });
  });

  it("throws a 403 FORBIDDEN HTTPException for a fixture header with another value", async () => {
    const res = await makeApp(null).request("/e2e", {
      headers: { [e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER]: "full-access" },
    });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(await res.json()).toEqual({ status: httpStatus.FORBIDDEN, message: errors.FORBIDDEN });
  });
});

describe("requireOrganizationIdParam", () => {
  it("returns the organizationId when it is a valid UUID", async () => {
    const organizationId = "11111111-1111-4111-8111-111111111111";
    const res = await makeApp(null).request(`/organizations/${organizationId}`);

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ organizationId });
  });

  it("throws a 400 INVALID_DATA HTTPException when the organizationId is not a UUID", async () => {
    const res = await makeApp(null).request("/organizations/not-a-uuid");

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(await res.json()).toEqual({
      status: httpStatus.BAD_REQUEST,
      message: errors.INVALID_DATA,
    });
  });
});

describe("requireInviteIdParam", () => {
  it("returns the inviteId when it is a valid UUID", async () => {
    const inviteId = "33333333-3333-4333-8333-333333333333";
    const res = await makeApp(null).request(`/invites/${inviteId}`);

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ inviteId });
  });

  it.each([
    ["isn't a UUID", "/invites/not-a-uuid"],
    ["is missing", "/invites"],
  ])("throws a 400 INVALID_DATA HTTPException when the inviteId %s", async (_, path) => {
    const res = await makeApp(null).request(path);

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(await res.json()).toEqual({
      status: httpStatus.BAD_REQUEST,
      message: errors.INVALID_DATA,
    });
  });
});

describe("requireJsonBody", () => {
  async function postBody(body: string): Promise<Response> {
    return makeApp(null).request("/bodies", {
      body,
      headers: { "Content-Type": "application/json" },
      method: "POST",
    });
  }

  it("returns the body as the schema parses it", async () => {
    const res = await postBody(JSON.stringify({ name: "  Daily  " } satisfies NamedBody));

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ name: "Daily" });
  });

  it("throws a 400 INVALID_DATA HTTPException for a body the schema rejects", async () => {
    const res = await postBody(JSON.stringify({ name: "" } satisfies NamedBody));

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(await res.json()).toEqual({
      status: httpStatus.BAD_REQUEST,
      message: errors.INVALID_DATA,
    });
  });

  it("throws a 400 INVALID_DATA HTTPException for a body that is not JSON", async () => {
    const res = await postBody("{not json");

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(await res.json()).toEqual({
      status: httpStatus.BAD_REQUEST,
      message: errors.INVALID_DATA,
    });
  });
});

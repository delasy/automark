import { OpenAPIHono } from "@hono/zod-openapi";
import { e2e, errors, httpStatus } from "@huglead/shared/constants";
import { E2eEmailListResponseSchema, ErrorResponseSchema } from "@huglead/shared/dtos";
import type { MiddlewareHandler } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";

const h = vi.hoisted(() => ({
  mockEnv: { E2E: true },
}));

vi.mock("../../../src/env.js", () => ({ env: h.mockEnv }));
vi.mock("../../../src/middlewares/limiter.middleware.js", () => ({
  userLimiter: (): MiddlewareHandler => async (_c, next) => {
    await next();
  },
}));

const { applyErrorHandler } = await import("../../../src/lib/error-handler.js");
const { recordE2eEmail } = await import("../../../src/lib/e2e-outbox.js");
const { registerEmailE2eRoutes } = await import("../../../src/routes/email-e2e.route.js");

const EMAILS_PATH = "/api/e2e/emails";
const UNVERIFIED_PATH = "/api/e2e/users/me/email-unverified";
const FIXTURE_HEADERS = {
  [e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER]: e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE,
};

const caller: NonNullable<AppEnv["Variables"]["user"]> = {
  id: "u_caller",
  email: "caller@example.com",
  name: "Caller",
  emailVerified: true,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  image: null,
};

function makeApp(user: AppEnv["Variables"]["user"] = caller) {
  const app = new OpenAPIHono<AppEnv>();
  applyErrorHandler(app);
  app.use("*", async (c, next) => {
    c.set("user", user);
    c.set("session", null);
    await next();
  });
  registerEmailE2eRoutes(app);
  return app;
}

function emailsPath(to: string): string {
  return `${EMAILS_PATH}?${new URLSearchParams({ to }).toString()}`;
}

async function expectError(res: Response, status: number, message: string): Promise<void> {
  expect(res.status).toBe(status);
  expect(ErrorResponseSchema.parse(await res.json())).toEqual({ success: false, message });
}

beforeEach(() => {
  h.mockEnv.E2E = true;
});

describe("GET /api/e2e/emails", () => {
  it("lists the emails sent to the address, newest first, ignoring case", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-04-01T00:00:00.000Z"));
    recordE2eEmail({
      kind: "email-verification",
      to: "Reader@Example.com",
      url: "https://app.test/verify",
    });
    vi.setSystemTime(new Date("2026-04-01T00:00:01.000Z"));
    recordE2eEmail({
      kind: "magic-link",
      to: "someone-else@example.com",
      url: "https://app.test/magic",
    });
    vi.setSystemTime(new Date("2026-04-01T00:00:02.000Z"));
    recordE2eEmail({ kind: "password-changed", to: "reader@example.com", url: null });
    vi.useRealTimers();

    const res = await makeApp().request(emailsPath("READER@example.com"), {
      headers: FIXTURE_HEADERS,
    });

    expect(res.status).toBe(httpStatus.OK);
    expect(E2eEmailListResponseSchema.parse(await res.json())).toEqual({
      success: true,
      data: [
        {
          kind: "password-changed",
          to: "reader@example.com",
          url: null,
          sentAt: "2026-04-01T00:00:02.000Z",
        },
        {
          kind: "email-verification",
          to: "Reader@Example.com",
          url: "https://app.test/verify",
          sentAt: "2026-04-01T00:00:00.000Z",
        },
      ],
    });
  });

  it("answers an empty list for an address nothing was sent to", async () => {
    const res = await makeApp().request(emailsPath("nobody@example.com"), {
      headers: FIXTURE_HEADERS,
    });

    expect(res.status).toBe(httpStatus.OK);
    expect(E2eEmailListResponseSchema.parse(await res.json())).toEqual({
      success: true,
      data: [],
    });
  });

  it("answers 400 without a valid address", async () => {
    const missing = await makeApp().request(EMAILS_PATH, { headers: FIXTURE_HEADERS });
    await expectError(missing, 400, errors.INVALID_DATA);

    const invalid = await makeApp().request(emailsPath("not-an-email"), {
      headers: FIXTURE_HEADERS,
    });
    await expectError(invalid, 400, errors.INVALID_DATA);
  });

  it("answers 401 without a session", async () => {
    const res = await makeApp(null).request(emailsPath("nobody@example.com"), {
      headers: FIXTURE_HEADERS,
    });

    await expectError(res, 401, errors.UNAUTHORIZED);
  });

  it("answers 403 without the fixture header", async () => {
    const res = await makeApp().request(emailsPath("nobody@example.com"));

    await expectError(res, 403, errors.FORBIDDEN);
  });
});

describe("POST /api/e2e/users/me/email-unverified", () => {
  it("answers 401 without a session", async () => {
    const res = await makeApp(null).request(UNVERIFIED_PATH, {
      method: "POST",
      headers: FIXTURE_HEADERS,
    });

    await expectError(res, 401, errors.UNAUTHORIZED);
  });
});

describe("email E2E routes", () => {
  it("aren't served outside E2E", async () => {
    h.mockEnv.E2E = false;
    const app = makeApp();

    const list = await app.request(emailsPath("nobody@example.com"), { headers: FIXTURE_HEADERS });
    const unverify = await app.request(UNVERIFIED_PATH, {
      method: "POST",
      headers: FIXTURE_HEADERS,
    });

    expect(list.status).toBe(httpStatus.NOT_FOUND);
    expect(unverify.status).toBe(httpStatus.NOT_FOUND);
  });
});

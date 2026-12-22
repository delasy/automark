import { httpStatus } from "@automark/shared/constants";
import type { LoginMethodBody } from "@automark/shared/validators";
import { OpenAPIHono } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";
import {
  loginMethodRoute,
  makeLoginMethodHandler,
} from "../../../src/routes/auth-login-method.route.js";
import type { AccountService } from "../../../src/services/account.service.js";

function makeAccountService() {
  return { resolveLoginMethod: vi.fn<AccountService["resolveLoginMethod"]>() };
}

interface Deps {
  accountService: ReturnType<typeof makeAccountService>;
}

function makeDeps(): Deps {
  return { accountService: makeAccountService() };
}

function makeApp(deps: Deps) {
  const app = new OpenAPIHono<AppEnv>();

  app.use("*", async (c, next) => {
    c.set("user", null);
    c.set("session", null);
    await next();
  });

  app.openapi(loginMethodRoute, makeLoginMethodHandler(deps));

  app.onError((err, c) => {
    if (err instanceof HTTPException) {
      return c.json({ success: false, message: err.message }, err.status);
    }
    return c.json({ success: false, message: "unknown" }, httpStatus.INTERNAL_SERVER_ERROR);
  });

  return app;
}

function post(app: ReturnType<typeof makeApp>, body: unknown) {
  return app.request("/api/login-method", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/login-method", () => {
  it("normalizes the email (trim + lowercase) before resolving the method", async () => {
    const deps = makeDeps();
    deps.accountService.resolveLoginMethod.mockResolvedValueOnce("password");

    const res = await post(makeApp(deps), { email: "  Alice@Automark.com  " });

    expect(res.status).toBe(httpStatus.OK);
    expect(deps.accountService.resolveLoginMethod).toHaveBeenCalledWith(
      "alice@automark.com",
      expect.any(Headers),
      undefined,
    );
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("passes the page to return to after signing in along with the email", async () => {
    const deps = makeDeps();
    deps.accountService.resolveLoginMethod.mockResolvedValueOnce("magic_link_sent");

    const res = await post(makeApp(deps), {
      email: "alice@automark.com",
      returnPath: "/account?email-changed=1",
    } satisfies LoginMethodBody);

    expect(res.status).toBe(httpStatus.OK);
    expect(deps.accountService.resolveLoginMethod).toHaveBeenCalledWith(
      "alice@automark.com",
      expect.any(Headers),
      "/account?email-changed=1",
    );
  });

  it("refuses a page to return to that leaves the site, resolving nothing", async () => {
    const deps = makeDeps();

    const res = await post(makeApp(deps), {
      email: "alice@automark.com",
      returnPath: "//evil.example/account",
    } satisfies LoginMethodBody);

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(deps.accountService.resolveLoginMethod).not.toHaveBeenCalled();
  });
});

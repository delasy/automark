import { httpStatus } from "@automark/shared/constants";
import { ErrorScope } from "@automark/shared/error-tracking";
import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";

interface AuthSession {
  user: {
    id: string;
    email: string;
    name: string;
    emailVerified: boolean;
  };
  session: {
    id: string;
    userId: string;
    expiresAt: Date;
  };
}

interface GetSessionArgs {
  headers: Headers;
  returnHeaders: boolean;
}

interface GetSessionAnswer {
  headers: Headers;
  response: AuthSession | null;
}

const { getSession } = vi.hoisted(() => ({
  getSession: vi.fn<(args: GetSessionArgs) => Promise<GetSessionAnswer>>(),
}));

vi.mock("../../../src/lib/auth.js", () => ({
  auth: { api: { getSession } },
}));

const mockSetUser = vi.spyOn(ErrorScope.prototype, "setUser");

const { attachSession } = await import("../../../src/middlewares/session.middleware.js");

const aliceSession: AuthSession = {
  user: {
    id: "u_1",
    email: "alice@example.com",
    name: "Alice",
    emailVerified: true,
  },
  session: {
    id: "s_1",
    userId: "u_1",
    expiresAt: new Date("2030-01-01T00:00:00.000Z"),
  },
};

function answer(response: AuthSession | null, setCookies: string[] = []): GetSessionAnswer {
  const headers = new Headers();

  for (const cookie of setCookies) {
    headers.append("Set-Cookie", cookie);
  }

  return { headers, response };
}

function makeApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.use("*", attachSession);

  app.get("/", (c) =>
    c.json({
      user: c.get("user"),
      session: c.get("session"),
    }),
  );

  app.get("/catalog", (c) => {
    c.header("cache-control", "public, max-age=300");
    return c.json({ plans: [] });
  });

  return app;
}

const REFRESHED_COOKIES = [
  "better-auth.session_data=signed; Path=/; HttpOnly; Max-Age=60",
  "better-auth.session_token=token; Path=/; HttpOnly",
];

describe("attachSession", () => {
  beforeEach(() => {
    getSession.mockReset();
    mockSetUser.mockClear();
  });

  it("sets user and session to null when getSession returns null", async () => {
    getSession.mockResolvedValueOnce(answer(null));

    const app = makeApp();
    const res = await app.request("/");
    const body = (await res.json()) as { user: unknown; session: unknown };

    expect(body.user).toBeNull();
    expect(body.session).toBeNull();
  });

  it("populates user and session when getSession returns a session", async () => {
    getSession.mockResolvedValueOnce(answer(aliceSession));

    const app = makeApp();
    const res = await app.request("/", { headers: { cookie: "session=abc" } });
    const body = (await res.json()) as {
      user: AuthSession["user"];
      session: AuthSession["session"];
    };

    expect(body.user).toEqual({
      id: "u_1",
      email: "alice@example.com",
      name: "Alice",
      emailVerified: true,
    });
    expect(body.session?.id).toBe("s_1");
    expect(body.session?.userId).toBe("u_1");
  });

  it("propagates getSession errors to the global error handler", async () => {
    const err = new Error("auth failed");
    getSession.mockRejectedValueOnce(err);

    const app = makeApp();
    app.onError((e, c) =>
      c.json(
        { caught: e instanceof Error ? e.message : "unknown" },
        httpStatus.INTERNAL_SERVER_ERROR,
      ),
    );

    const res = await app.request("/");
    expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    expect(await res.json()).toEqual({ caught: "auth failed" });
  });

  it("passes each cookie a session read refreshes on to the response", async () => {
    getSession.mockResolvedValueOnce(answer(aliceSession, REFRESHED_COOKIES));

    const res = await makeApp().request("/", { headers: { cookie: "session=abc" } });

    expect(res.headers.getSetCookie()).toEqual(REFRESHED_COOKIES);
  });

  it("keeps the refreshed session cookies off a response a shared cache may store", async () => {
    getSession.mockResolvedValueOnce(answer(aliceSession, REFRESHED_COOKIES));

    const res = await makeApp().request("/catalog", { headers: { cookie: "session=abc" } });

    expect(res.status).toBe(httpStatus.OK);
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it("attaches the authenticated user's id, and no email, to the request's error scope", async () => {
    getSession.mockResolvedValueOnce(answer(aliceSession));

    const app = makeApp();
    await app.request("/", { headers: { cookie: "session=abc" } });

    expect(mockSetUser).toHaveBeenCalledWith("u_1");
  });

  it("clears the error scope's user (setUser(null)) when there is no session", async () => {
    getSession.mockResolvedValueOnce(answer(null));

    const app = makeApp();
    await app.request("/");

    expect(mockSetUser).toHaveBeenCalledWith(null);
  });
});

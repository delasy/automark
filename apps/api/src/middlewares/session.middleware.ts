import { auth } from "../lib/auth.js";
import { withErrorScope } from "../lib/error-reporting.js";
import { factory } from "../lib/factory.js";
import { timeStage } from "../lib/request-timing.js";

function isSharedCacheable(res: Response): boolean {
  return (res.headers.get("cache-control") ?? "")
    .split(",")
    .some((directive) => directive.trim().toLowerCase() === "public");
}

export const attachSession = factory.createMiddleware(async (c, next) => {
  return await withErrorScope(async (scope) => {
    const { headers, response: session } = await timeStage("session", () =>
      auth.api.getSession({ headers: c.req.raw.headers, returnHeaders: true }),
    );

    if (session) {
      c.set("user", session.user);
      c.set("session", session.session);
      scope.setUser(session.user.id);
    } else {
      c.set("user", null);
      c.set("session", null);
      scope.setUser(null);
    }

    await next();

    const cookies = headers.getSetCookie();

    if (cookies.length === 0 || isSharedCacheable(c.res)) {
      return;
    }

    for (const cookie of cookies) {
      c.res.headers.append("Set-Cookie", cookie);
    }
  });
});

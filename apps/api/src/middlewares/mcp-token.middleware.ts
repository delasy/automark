import { requireMcpAuth } from "@huglead/auth";
import { repositories, type User } from "@huglead/db";
import { errors, httpStatus, time } from "@huglead/shared/constants";
import { toErrorResponseDto } from "@huglead/shared/dtos";
import type { Context } from "hono";
import * as z from "zod";
import { oauthServer } from "../constants/oauth-server.constant.js";
import { env } from "../env.js";
import { auth, mcpResource } from "../lib/auth.js";
import { requireUser } from "../lib/context.js";
import { withErrorScope } from "../lib/error-reporting.js";
import { factory, type AppEnv } from "../lib/factory.js";

const ISSUER = `${env.BASE_URL}${oauthServer.ISSUER_PATH}`;
const UNKNOWN_USER_CHALLENGE = `Bearer error="invalid_token", resource_metadata="${env.BASE_URL}${oauthServer.RESOURCE_METADATA_PATH}"`;

const TokenClaimsSchema = z.object({ sub: z.string(), azp: z.string(), iat: z.number() });

// A token stays valid for an hour, but a password reset or "sign out everywhere" has to end it at
// once. Those delete the person's consents, so a token counts only with a consent at least as old as
// itself: connecting the same assistant again must not revive the old one. `iat` is in whole seconds.
async function findTokenUser(claims: unknown): Promise<User | null> {
  const token = TokenClaimsSchema.safeParse(claims);

  if (!token.success) {
    return null;
  }

  const { azp, iat, sub } = token.data;
  const [user, agreed] = await Promise.all([
    repositories.user.findById(sub),
    repositories.oauthConsent.existsFromBefore(sub, azp, new Date((iat + 1) * time.ONE_SECOND)),
  ]);

  return agreed ? user : null;
}

function refuseUnknownUser(c: Context<AppEnv>): Response {
  return c.json(toErrorResponseDto(errors.UNAUTHORIZED), httpStatus.UNAUTHORIZED, {
    "WWW-Authenticate": UNKNOWN_USER_CHALLENGE,
  });
}

export const requireMcpToken = factory.createMiddleware(async (c, next) => {
  const guarded = requireMcpAuth(
    auth,
    async (_request, claims) =>
      withErrorScope(async (scope) => {
        const user = await findTokenUser(claims);

        c.set("user", user);
        c.set("session", null);
        scope.setUser(user?.id ?? null);

        if (user === null) {
          return refuseUnknownUser(c);
        }

        requireUser(c);
        await next();
        return c.res;
      }),
    { resource: mcpResource, issuer: ISSUER },
  );

  return guarded(c.req.raw);
});

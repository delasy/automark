import { e2e, errors, httpStatus } from "@huglead/shared/constants";
import { readJsonBodyOrNull } from "@huglead/shared/utils";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import * as z from "zod";
import type { AppEnv } from "./factory.js";

const UuidSchema = z.uuid();

export function requireUser(c: Context<AppEnv>): NonNullable<AppEnv["Variables"]["user"]> {
  const user = c.get("user");

  if (!user) {
    throw new HTTPException(httpStatus.UNAUTHORIZED, { message: errors.UNAUTHORIZED });
  }

  if (!user.emailVerified) {
    throw new HTTPException(httpStatus.FORBIDDEN, { message: errors.FORBIDDEN });
  }

  return user;
}

export function requireE2eFixtureAccess(c: Context<AppEnv>): void {
  if (
    c.req.header(e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER) !== e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE
  ) {
    throw new HTTPException(httpStatus.FORBIDDEN, { message: errors.FORBIDDEN });
  }
}

function requireUuidParam(c: Context<AppEnv>, name: string): string {
  const value = c.req.param(name);

  if (!value || !UuidSchema.safeParse(value).success) {
    throw new HTTPException(httpStatus.BAD_REQUEST, { message: errors.INVALID_DATA });
  }

  return value;
}

export function requireOrganizationIdParam(c: Context<AppEnv>): string {
  return requireUuidParam(c, "organizationId");
}

export function requireInviteIdParam(c: Context<AppEnv>): string {
  return requireUuidParam(c, "inviteId");
}

export async function requireJsonBody<T extends z.ZodType>(
  c: Context<AppEnv>,
  schema: T,
): Promise<z.output<T>> {
  const body = schema.safeParse(await readJsonBodyOrNull(c.req.raw));

  if (!body.success) {
    throw new HTTPException(httpStatus.BAD_REQUEST, { message: errors.INVALID_DATA });
  }

  return body.data;
}

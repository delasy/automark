import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { e2e, httpStatus, time } from "@huglead/shared/constants";
import {
  ErrorResponseSchema,
  OrganizationResponseSchema,
  toOrganizationDto,
  type OrganizationDto,
} from "@huglead/shared/dtos";
import {
  CreateOrganizationBodySchema,
  type CreateOrganizationBody,
} from "@huglead/shared/validators";
import { env } from "../env.js";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { organizationService } from "../services/index.js";
import { organizationLogoUrl } from "./organization-route-common.js";

export const organizationsCreateRoute = createRoute({
  method: "post",
  path: "/api/organizations",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    body: {
      content: { "application/json": { schema: CreateOrganizationBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.CREATED]: {
      content: { "application/json": { schema: OrganizationResponseSchema } },
      description: "Newly created organization",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invalid request",
    },
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Slug taken or reserved",
    },
  },
});

export async function createOrganization(
  userId: string,
  body: CreateOrganizationBody,
  fixtureAccess: string | undefined,
): Promise<OrganizationDto> {
  const fixtureSubscription = fixtureAccess === e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE;
  const organization = await organizationService.create(userId, body.name, body.slug, {
    fixtureSubscription,
  });

  return toOrganizationDto(
    organization,
    "owner",
    fixtureSubscription ? "normal" : "restricted",
    !fixtureSubscription,
    organizationLogoUrl(organization),
  );
}

export const organizationsCreateHandler: RouteHandler<
  typeof organizationsCreateRoute,
  AppEnv
> = async (c) => {
  const user = requireUser(c);
  const fixtureAccess = env.E2E ? c.req.header(e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER) : undefined;
  const data = await createOrganization(user.id, c.req.valid("json"), fixtureAccess);

  return c.json({ success: true, data }, httpStatus.CREATED);
};

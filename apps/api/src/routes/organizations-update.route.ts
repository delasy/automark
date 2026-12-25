import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import {
  ErrorResponseSchema,
  OrganizationResponseSchema,
  toOrganizationDto,
  type OrganizationDto,
} from "@huglead/shared/dtos";
import {
  UpdateOrganizationBodySchema,
  type UpdateOrganizationBody,
} from "@huglead/shared/validators";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireOrganizationAdminOf } from "../middlewares/organization.middleware.js";
import { organizationPlanService, organizationService } from "../services/index.js";
import {
  OrganizationIdParamsSchema,
  organizationLogoUrl,
  organizationNotFoundResponse,
} from "./organization-route-common.js";

export const organizationsUpdateRoute = createRoute({
  method: "patch",
  path: "/api/organizations/{organizationId}",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: OrganizationIdParamsSchema,
    body: {
      content: { "application/json": { schema: UpdateOrganizationBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: OrganizationResponseSchema } },
      description: "Updated organization",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invalid request",
    },
    [httpStatus.FORBIDDEN]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Caller is not an organization owner or admin",
    },
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Slug taken or reserved",
    },
  },
});

export async function updateOrganization(
  userId: string,
  organizationId: string,
  body: UpdateOrganizationBody,
): Promise<OrganizationDto> {
  const { viewerRole } = await requireOrganizationAdminOf(organizationId, userId);
  const organization = await organizationService.update(organizationId, body);
  const { accessState, status } = await organizationPlanService.getPlanView(organizationId);
  const onboardingRequired = viewerRole === "owner" && status === null;

  return toOrganizationDto(
    organization,
    viewerRole,
    accessState,
    onboardingRequired,
    organizationLogoUrl(organization),
  );
}

export const organizationsUpdateHandler: RouteHandler<
  typeof organizationsUpdateRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  const data = await updateOrganization(requireUser(c).id, organizationId, c.req.valid("json"));

  return c.json({ success: true, data }, httpStatus.OK);
};

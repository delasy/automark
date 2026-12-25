import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import {
  AvatarPresignResponseSchema,
  ErrorResponseSchema,
  OrganizationLogoResponseSchema,
} from "@huglead/shared/dtos";
import { AvatarConfirmBodySchema, AvatarPresignBodySchema } from "@huglead/shared/validators";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireOrganizationAdminOf } from "../middlewares/organization.middleware.js";
import { organizationLogoService } from "../services/index.js";
import {
  organizationAdminOnlyResponse,
  OrganizationIdParamsSchema,
  organizationNotFoundResponse,
  organizationRestrictedResponse,
} from "./organization-route-common.js";

const refusals = {
  [httpStatus.UNAUTHORIZED]: {
    content: { "application/json": { schema: ErrorResponseSchema } },
    description: "Not authenticated",
  },
  [httpStatus.PAYMENT_REQUIRED]: organizationRestrictedResponse,
  [httpStatus.FORBIDDEN]: organizationAdminOnlyResponse,
  [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
} as const;

export const organizationLogoPresignRoute = createRoute({
  method: "post",
  path: "/api/organizations/{organizationId}/logo/presign",
  middleware: [userLimiter(time.ONE_MINUTE, 30)],
  request: {
    params: OrganizationIdParamsSchema,
    body: {
      content: { "application/json": { schema: AvatarPresignBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.CREATED]: {
      content: { "application/json": { schema: AvatarPresignResponseSchema } },
      description: "Presigned upload target for the logo",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invalid body or disallowed media type / size",
    },
    ...refusals,
  },
});

export const organizationLogoConfirmRoute = createRoute({
  method: "post",
  path: "/api/organizations/{organizationId}/logo",
  middleware: [userLimiter(time.ONE_MINUTE, 30)],
  request: {
    params: OrganizationIdParamsSchema,
    body: {
      content: { "application/json": { schema: AvatarConfirmBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: OrganizationLogoResponseSchema } },
      description: "Logo set to the uploaded object",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "Invalid body, an address outside the organization's folder, an upload that was never " +
        "completed, or one that is not an allowed image",
    },
    ...refusals,
  },
});

export const organizationLogoDeleteRoute = createRoute({
  method: "delete",
  path: "/api/organizations/{organizationId}/logo",
  middleware: [userLimiter(time.ONE_MINUTE, 30)],
  request: {
    params: OrganizationIdParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: OrganizationLogoResponseSchema } },
      description: "Logo removed",
    },
    ...refusals,
  },
});

export const organizationLogoPresignHandler: RouteHandler<
  typeof organizationLogoPresignRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  await requireOrganizationAdminOf(organizationId, requireUser(c).id);
  const data = await organizationLogoService.presign(organizationId, c.req.valid("json"));

  return c.json({ success: true, data }, httpStatus.CREATED);
};

export const organizationLogoConfirmHandler: RouteHandler<
  typeof organizationLogoConfirmRoute,
  AppEnv
> = async (c) => {
  const { organization } = await requireOrganizationAdminOf(
    c.req.valid("param").organizationId,
    requireUser(c).id,
  );
  const logoUrl = await organizationLogoService.confirm(
    organization,
    c.req.valid("json").publicUrl,
  );

  return c.json({ success: true, data: { logoUrl } }, httpStatus.OK);
};

export const organizationLogoDeleteHandler: RouteHandler<
  typeof organizationLogoDeleteRoute,
  AppEnv
> = async (c) => {
  const { organization } = await requireOrganizationAdminOf(
    c.req.valid("param").organizationId,
    requireUser(c).id,
  );
  await organizationLogoService.remove(organization);

  return c.json({ success: true, data: { logoUrl: null } }, httpStatus.OK);
};

import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import {
  AvatarPresignResponseSchema,
  ErrorResponseSchema,
  TeamLogoResponseSchema,
} from "@huglead/shared/dtos";
import { AvatarConfirmBodySchema, AvatarPresignBodySchema } from "@huglead/shared/validators";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireTeamAdminOf } from "../middlewares/team.middleware.js";
import { teamLogoService } from "../services/index.js";
import {
  teamAdminOnlyResponse,
  TeamIdParamsSchema,
  teamNotFoundResponse,
  teamRestrictedResponse,
} from "./team-route-common.js";

const refusals = {
  [httpStatus.UNAUTHORIZED]: {
    content: { "application/json": { schema: ErrorResponseSchema } },
    description: "Not authenticated",
  },
  [httpStatus.PAYMENT_REQUIRED]: teamRestrictedResponse,
  [httpStatus.FORBIDDEN]: teamAdminOnlyResponse,
  [httpStatus.NOT_FOUND]: teamNotFoundResponse,
} as const;

export const teamLogoPresignRoute = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/logo/presign",
  middleware: [userLimiter(time.ONE_MINUTE, 30)],
  request: {
    params: TeamIdParamsSchema,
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

export const teamLogoConfirmRoute = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/logo",
  middleware: [userLimiter(time.ONE_MINUTE, 30)],
  request: {
    params: TeamIdParamsSchema,
    body: {
      content: { "application/json": { schema: AvatarConfirmBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: TeamLogoResponseSchema } },
      description: "Logo set to the uploaded object",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "Invalid body, an address outside the team's folder, an upload that was never " +
        "completed, or one that is not an allowed image",
    },
    ...refusals,
  },
});

export const teamLogoDeleteRoute = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/logo",
  middleware: [userLimiter(time.ONE_MINUTE, 30)],
  request: {
    params: TeamIdParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: TeamLogoResponseSchema } },
      description: "Logo removed",
    },
    ...refusals,
  },
});

export const teamLogoPresignHandler: RouteHandler<typeof teamLogoPresignRoute, AppEnv> = async (
  c,
) => {
  const { teamId } = c.req.valid("param");
  await requireTeamAdminOf(teamId, requireUser(c).id);
  const data = await teamLogoService.presign(teamId, c.req.valid("json"));

  return c.json({ success: true, data }, httpStatus.CREATED);
};

export const teamLogoConfirmHandler: RouteHandler<typeof teamLogoConfirmRoute, AppEnv> = async (
  c,
) => {
  const { team } = await requireTeamAdminOf(c.req.valid("param").teamId, requireUser(c).id);
  const logoUrl = await teamLogoService.confirm(team, c.req.valid("json").publicUrl);

  return c.json({ success: true, data: { logoUrl } }, httpStatus.OK);
};

export const teamLogoDeleteHandler: RouteHandler<typeof teamLogoDeleteRoute, AppEnv> = async (
  c,
) => {
  const { team } = await requireTeamAdminOf(c.req.valid("param").teamId, requireUser(c).id);
  await teamLogoService.remove(team);

  return c.json({ success: true, data: { logoUrl: null } }, httpStatus.OK);
};

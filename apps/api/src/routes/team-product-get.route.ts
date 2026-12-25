import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import {
  ErrorResponseSchema,
  TeamProductResponseSchema,
  toProductDto,
  type ProductDto,
} from "@huglead/shared/dtos";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireTeamMembershipOf } from "../middlewares/team.middleware.js";
import { productService } from "../services/index.js";
import { TeamIdParamsSchema, teamNotFoundResponse } from "./team-route-common.js";

export const teamProductGetRoute = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/product",
  middleware: [userLimiter(time.ONE_SECOND * 5, 30)],
  request: {
    params: TeamIdParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: TeamProductResponseSchema } },
      description: "The team's product, or null when it has none",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invalid request",
    },
    [httpStatus.PAYMENT_REQUIRED]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "The team has no active subscription, and the caller is not its owner",
    },
    [httpStatus.NOT_FOUND]: teamNotFoundResponse,
  },
});

export async function getTeamProduct(userId: string, teamId: string): Promise<ProductDto | null> {
  await requireTeamMembershipOf(teamId, userId);
  const product = await productService.findOldestOfTeam(teamId);

  return product === null ? null : toProductDto(product);
}

export const teamProductGetHandler: RouteHandler<typeof teamProductGetRoute, AppEnv> = async (
  c,
) => {
  const { teamId } = c.req.valid("param");
  const data = await getTeamProduct(requireUser(c).id, teamId);

  return c.json({ success: true, data }, httpStatus.OK);
};

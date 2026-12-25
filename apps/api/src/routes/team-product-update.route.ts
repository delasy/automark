import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import {
  ErrorResponseSchema,
  ProductResponseSchema,
  toProductDto,
  type ProductDto,
} from "@huglead/shared/dtos";
import { UpdateProductBodySchema, type UpdateProductBody } from "@huglead/shared/validators";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireTeamAdminOf } from "../middlewares/team.middleware.js";
import { productService } from "../services/index.js";
import { TeamIdParamsSchema } from "./team-route-common.js";

export const teamProductUpdateRoute = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/product",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: TeamIdParamsSchema,
    body: {
      content: { "application/json": { schema: UpdateProductBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: ProductResponseSchema } },
      description: "Updated product",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "Invalid request, or a website that is not public (`WEBSITE_NOT_PUBLIC`) or was not " +
        "found (`WEBSITE_NOT_FOUND`)",
    },
    [httpStatus.PAYMENT_REQUIRED]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "The team has no active subscription, and the caller is not its owner",
    },
    [httpStatus.FORBIDDEN]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Caller is not a team owner or admin",
    },
    [httpStatus.NOT_FOUND]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Team not found, caller is not a member, or the team has no product",
    },
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "Profile being built (`PRODUCT_BUILDING`), or website of another product of the team " +
        "(`PRODUCT_WEBSITE_TAKEN`)",
    },
  },
});

export async function updateTeamProduct(
  userId: string,
  teamId: string,
  body: UpdateProductBody,
): Promise<ProductDto> {
  await requireTeamAdminOf(teamId, userId);

  return toProductDto(await productService.updateOldestOfTeam(teamId, body));
}

export const teamProductUpdateHandler: RouteHandler<typeof teamProductUpdateRoute, AppEnv> = async (
  c,
) => {
  const { teamId } = c.req.valid("param");
  const data = await updateTeamProduct(requireUser(c).id, teamId, c.req.valid("json"));

  return c.json({ success: true, data }, httpStatus.OK);
};

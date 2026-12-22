import { httpStatus, time } from "@automark/shared/constants";
import {
  PlanCatalogResponseSchema,
  toPlanCatalogDto,
  type PlanCatalogDto,
} from "@automark/shared/dtos";
import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { teamPlan as teamPlanConstants } from "../constants/team-plan.constant.js";
import type { AppEnv } from "../lib/factory.js";
import { getSelfServePlanPrices } from "../lib/payments/paddle-price-catalog.js";
import { ipLimiter } from "../middlewares/limiter.middleware.js";

const CATALOG_MAX_AGE_SECONDS = Math.floor(
  teamPlanConstants.PRICE_CATALOG_TTL_MS / time.ONE_SECOND,
);

export const plansListRoute = createRoute({
  method: "get",
  path: "/api/plans",
  middleware: [ipLimiter(time.ONE_MINUTE, 60, { failClosed: true })],
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: PlanCatalogResponseSchema } },
      description:
        "Every current plan and, for self-serve plans, the normal monthly and annual renewal " +
        "prices Paddle holds. A cycle whose live catalog price cannot be resolved reads `null`, " +
        "and Enterprise reads `null` for both.",
    },
  },
});

export async function listPlans(): Promise<PlanCatalogDto> {
  return toPlanCatalogDto(await getSelfServePlanPrices());
}

export const plansListHandler: RouteHandler<typeof plansListRoute, AppEnv> = async (c) => {
  const data = await listPlans();
  c.header("cache-control", `public, max-age=${CATALOG_MAX_AGE_SECONDS}`);
  return c.json({ success: true, data }, httpStatus.OK);
};

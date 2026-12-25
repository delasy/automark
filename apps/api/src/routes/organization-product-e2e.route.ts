import type { OpenAPIHono } from "@hono/zod-openapi";
import { type ProductUpdate, repositories } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import { type SeedProductE2eBody, SeedProductE2eBodySchema } from "@huglead/shared/validators";
import { organizationWebsite } from "../engine/profile/website.js";
import { env } from "../env.js";
import {
  requireE2eFixtureAccess,
  requireJsonBody,
  requireOrganizationIdParam,
  requireUser,
} from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireOrganizationOwner } from "../middlewares/organization.middleware.js";

const E2E_PRODUCT_ROUTE = "/api/e2e/organizations/:organizationId/product";

const PROFILE: ProductUpdate = {
  description: "Reminds late payers for small design studios.",
  icp: "Owners of small design studios",
  industry: "Software",
  keyFeatures: ["Automatic reminders"],
  name: "Seeded product",
  offer: "Reminds late payers",
  painPoints: ["clients pay late"],
  status: "ready",
};

const STATES: Readonly<Record<SeedProductE2eBody["state"], ProductUpdate>> = {
  analyzed: { ...PROFILE, onboardingStep: "website" },
  analyzing: { onboardingStep: "website", status: "building" },
  failed: { onboardingStep: "website", status: "needs_description" },
  finished: { ...PROFILE, onboardingStep: null },
};

export function registerOrganizationProductE2eRoute(app: OpenAPIHono<AppEnv>): void {
  if (!env.E2E) {
    return;
  }

  app.put(E2E_PRODUCT_ROUTE, userLimiter(time.ONE_MINUTE, 60), async (c) => {
    requireUser(c);
    requireE2eFixtureAccess(c);

    const organizationId = requireOrganizationIdParam(c);
    const { state } = await requireJsonBody(c, SeedProductE2eBodySchema);
    await requireOrganizationOwner(c, organizationId);

    const website = new URL(`https://${organizationId}.example`);
    const { name, productId, url } = organizationWebsite(organizationId, website);
    const existing = await repositories.product.findByOrganizationId(organizationId);
    const id = existing?.id ?? productId;
    await repositories.product.createIfOrganizationHasNone({ id, name, organizationId, url });
    await repositories.product.update(id, STATES[state]);

    return c.json({ success: true as const }, httpStatus.OK);
  });
}

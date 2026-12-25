import type { OpenAPIHono } from "@hono/zod-openapi";
import { type ProductUpdate, repositories } from "@huglead/db";
import { httpStatus, leadPreview, time } from "@huglead/shared/constants";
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

const TARGETING: ProductUpdate = {
  campaignGoal: "conversations",
  tone: "direct",
  targetTitles: ["Studio owner", "Creative director"],
  targetIndustries: ["Advertising and marketing", "Design"],
  targetLocations: ["Europe", "United States"],
  targetCompanyTypes: ["Private company"],
  targetCompanySizes: ["1-10", "11-50"],
  exclusions: ["recruiting agency"],
  keywords: ["clients pay late", "unpaid invoices"],
  keywordSuggestions: ["chase a client for money", "invoice reminder tool"],
  competitors: [
    {
      name: "Seeded rival",
      domain: "rival.example",
      linkedinUrl: "https://linkedin.com/company/seeded-rival",
      xHandle: null,
    },
  ],
};

function previewStartedAgo(milliseconds: number): Date {
  return new Date(Date.now() - milliseconds + leadPreview.WINDOW_MS);
}

function changesFor(state: SeedProductE2eBody["state"]): ProductUpdate {
  const targeted: ProductUpdate = { ...PROFILE, ...TARGETING, onboardingStep: "titles" };

  switch (state) {
    case "analyzed":
      return { ...PROFILE, onboardingStep: "website" };
    case "analyzing":
      return { onboardingStep: "website", status: "building" };
    case "failed":
      return { onboardingStep: "website", status: "needs_description" };
    case "finished":
      return { ...PROFILE, onboardingStep: null };
    case "previewed":
      return {
        ...targeted,
        onboardingStep: "leads",
        previewEndsAt: previewStartedAgo(2 * leadPreview.SEARCH_MS),
      };
    case "previewing":
      return {
        ...targeted,
        onboardingStep: "leads",
        previewEndsAt: previewStartedAgo(0),
        status: "building",
      };
    case "targeted":
      return targeted;
  }
}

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
    await repositories.product.update(id, changesFor(state));

    return c.json({ success: true as const }, httpStatus.OK);
  });
}

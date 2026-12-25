import { routes } from "@huglead/shared/constants";
import * as z from "zod";
import { env } from "../../env.js";
import { organizationPlanService, organizationService } from "../../services/index.js";
import { defineTool, ToolError } from "./define-tool.js";

export const manageBilling = defineTool({
  name: "manage_billing",
  title: "Manage billing",
  description:
    "Gives the link where the founder pays for Huglead, updates their card or cancels. It only answers with the link; it never changes the subscription.",
  input: z.object({}),
  hints: { readOnly: true, destructive: false },
  requiresPlan: false,
  handler: async ({ organizationId, userId }) => {
    const membership = await organizationService.getMembershipAccess(organizationId, userId);

    if (membership === null) {
      throw new ToolError("not_found", "This account has no such organization.");
    }

    const { access, organization } = membership;
    organizationPlanService.assertAccessible(access);

    return {
      plan: "active",
      billing_url: `${env.APP_URL}${routes.organizationBilling(organization.slug)}`,
      next_step: "Give the founder this billing link. They update their card or cancel there.",
    };
  },
});

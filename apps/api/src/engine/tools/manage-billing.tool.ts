import { routes } from "@huglead/shared/constants";
import * as z from "zod";
import { env } from "../../env.js";
import { teamPlanService, teamService } from "../../services/index.js";
import { effectivePlanOf } from "../../services/team-plan.service.js";
import { defineTool, ToolError } from "./define-tool.js";

export const manageBilling = defineTool({
  name: "manage_billing",
  title: "Manage billing",
  description:
    "Gives the link where the founder pays for Huglead, or sees and changes their plan. It only answers with the link; it never changes a plan.",
  input: z.object({}),
  hints: { readOnly: true, destructive: false },
  requiresPlan: false,
  handler: async ({ teamId, userId }) => {
    const membership = await teamService.getMembershipAccess(teamId, userId);

    if (membership === null) {
      throw new ToolError("not_found", "This account has no such team.");
    }

    const { access, team } = membership;
    teamPlanService.assertAccessible(access);

    return {
      plan: effectivePlanOf(access),
      billing_url: `${env.APP_URL}${routes.teamBilling(team.slug)}`,
      next_step: "Give the founder this billing link. They see and change the plan there.",
    };
  },
});

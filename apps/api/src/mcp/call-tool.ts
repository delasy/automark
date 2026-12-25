import { routes } from "@huglead/shared/constants";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { ToolError, type Tool, type ToolResult } from "../engine/tools/define-tool.js";
import { env } from "../env.js";
import { reportError } from "../lib/error-reporting.js";
import { organizationPlanService, organizationService } from "../services/index.js";
import { OrganizationAccessRestrictedError } from "../services/organization-plan.service.js";

const CHECKOUT_ANSWER: ToolResult = {
  plan: "none",
  checkout_url: `${env.APP_URL}${routes.onboarding}`,
  next_step:
    "Give the founder this checkout link. Once the plan is active, call get_started again.",
};

const NOT_FOUND_MESSAGE = "not found";
const UNEXPECTED_MESSAGE = "Something went wrong on our side. Try again in a minute.";

function answerWith({ next_step: nextStep, ...result }: ToolResult): CallToolResult {
  const text = JSON.stringify({ ...result, next_step: nextStep });

  return { content: [{ type: "text", text }] };
}

function refuseWith(message: string): CallToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

async function runTool(tool: Tool, userId: string, input: unknown): Promise<ToolResult> {
  const organization = await organizationService.resolveLandingOrganizationWithAccess(userId);

  if (organization === null) {
    return CHECKOUT_ANSWER;
  }

  if (tool.requiresPlan) {
    organizationPlanService.assertAccessible(organization);
  }

  return tool.call({ organizationId: organization.id, userId }, input);
}

export async function callTool(
  tool: Tool,
  userId: string,
  input: unknown,
): Promise<CallToolResult> {
  try {
    return answerWith(await runTool(tool, userId, input));
  } catch (err) {
    if (err instanceof OrganizationAccessRestrictedError) {
      return answerWith(CHECKOUT_ANSWER);
    }

    if (err instanceof ToolError) {
      return refuseWith(err.code === "not_found" ? NOT_FOUND_MESSAGE : err.message);
    }

    reportError(err, { extra: { tool: tool.name } });
    return refuseWith(UNEXPECTED_MESSAGE);
  }
}

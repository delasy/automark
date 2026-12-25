import type { OrganizationWithViewerAccess } from "@huglead/db";
import { routes } from "@huglead/shared/constants";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { ToolError, type Tool, type ToolResult } from "../engine/tools/define-tool.js";
import { env } from "../env.js";
import { reportError } from "../lib/error-reporting.js";
import { organizationPlanService, organizationService } from "../services/index.js";
import { OrganizationAccessRestrictedError } from "../services/organization-plan.service.js";
import { chooseOrganization } from "./choose-organization.js";

const NOT_FOUND_MESSAGE = "not found";
const UNEXPECTED_MESSAGE = "Something went wrong on our side. Try again in a minute.";

function checkoutAnswer(path: string): ToolResult {
  return {
    plan: "none",
    checkout_url: `${env.APP_URL}${path}`,
    next_step:
      "Give the founder this checkout link. Once the plan is active, call get_started again.",
  };
}

function answerWith({ next_step: nextStep, ...result }: ToolResult): CallToolResult {
  const text = JSON.stringify({ ...result, next_step: nextStep });

  return { content: [{ type: "text", text }] };
}

function refuseWith(message: string): CallToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

interface ToolRun {
  checkoutPath: string;
  input: unknown;
  organization: OrganizationWithViewerAccess;
  tool: Tool;
  userId: string;
}

async function runFor({
  checkoutPath,
  input,
  organization,
  tool,
  userId,
}: ToolRun): Promise<ToolResult> {
  try {
    if (tool.requiresPlan) {
      organizationPlanService.assertAccessible(organization);
    }

    return await tool.call({ organizationId: organization.id, userId }, input);
  } catch (err) {
    if (err instanceof OrganizationAccessRestrictedError) {
      return checkoutAnswer(checkoutPath);
    }

    throw err;
  }
}

async function runTool(tool: Tool, userId: string, input: unknown): Promise<ToolResult> {
  const {
    organizations: [first, ...others],
  } = await organizationService.listWithAccessAndLastOrganizationForUser(userId);

  if (first === undefined) {
    return checkoutAnswer(routes.onboarding);
  }

  const choice = await chooseOrganization(tool, [first, ...others], input);

  if ("question" in choice) {
    return choice.question;
  }

  const { organization } = choice;
  const run = { input, organization, tool, userId };

  if (others.length === 0) {
    return runFor({ ...run, checkoutPath: routes.onboarding });
  }

  const checkoutPath = routes.onboardingOrganization(organization.id);
  const answer = await runFor({ ...run, checkoutPath });

  return tool.sameForEveryOrganization === true
    ? answer
    : { organization: organization.slug, ...answer };
}

export async function callTool(
  tool: Tool,
  userId: string,
  input: unknown,
): Promise<CallToolResult> {
  try {
    return answerWith(await runTool(tool, userId, input));
  } catch (err) {
    if (err instanceof ToolError) {
      return refuseWith(err.code === "not_found" ? NOT_FOUND_MESSAGE : err.message);
    }

    reportError(err, { extra: { tool: tool.name } });
    return refuseWith(UNEXPECTED_MESSAGE);
  }
}

import { repositories, type OrganizationWithViewerAccess } from "@huglead/db";
import { httpStatus, routes } from "@huglead/shared/constants";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { HTTPException } from "hono/http-exception";
import { ToolError, type Tool, type ToolResult } from "../engine/tools/define-tool.js";
import { env } from "../env.js";
import { reportError } from "../lib/error-reporting.js";
import { organizationPlanService, organizationService } from "../services/index.js";
import { OrganizationAccessRestrictedError } from "../services/organization-plan.service.js";
import { askForAnotherAccount, chooseOrganization } from "./choose-organization.js";
import type { McpCaller } from "./setup/setup-call.js";
import { isOpenForSetup } from "./setup/setup-stage.js";
import { setupTools } from "./setup/setup-tools.js";

const NOT_FOUND_MESSAGE = "not found";
const CONFLICT_MESSAGE =
  "Something else changed this at the same moment, so nothing was saved. Call get_started and go on from there.";
const UNEXPECTED_MESSAGE = "Something went wrong on our side. Try again in a minute.";

const CHECKOUT_STEP =
  "Give the founder this checkout link. Once the plan is active, call get_started again.";
const FINISH_SETUP_STEP =
  "This needs a plan, and the setup is not finished. Call get_started to go on with the setup, which ends with the first leads and the checkout link.";

function checkoutAnswer(path: string, nextStep = CHECKOUT_STEP): ToolResult {
  return { plan: "none", checkout_url: `${env.APP_URL}${path}`, next_step: nextStep };
}

function answerWith({ next_step: nextStep, ...result }: ToolResult): CallToolResult {
  const text = JSON.stringify({ ...result, next_step: nextStep });

  return { content: [{ type: "text", text }] };
}

function refuseWith(message: string): CallToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

interface ToolRun {
  caller: McpCaller;
  checkoutPath: string;
  input: unknown;
  organization: OrganizationWithViewerAccess;
  tool: Tool;
}

async function runWithPlan({
  caller,
  checkoutPath,
  input,
  organization,
  tool,
}: ToolRun): Promise<ToolResult> {
  try {
    return await tool.call({ organizationId: organization.id, userId: caller.user.id }, input);
  } catch (err) {
    if (err instanceof OrganizationAccessRestrictedError) {
      return checkoutAnswer(checkoutPath);
    }

    throw err;
  }
}

async function runFor(run: ToolRun): Promise<ToolResult> {
  const { caller, checkoutPath, input, organization, tool } = run;

  if (organizationPlanService.resolveAccessState(organization) === "normal") {
    return runWithPlan(run);
  }

  const product = await repositories.product.findByOrganizationId(organization.id);

  if (!isOpenForSetup(organization, product)) {
    return checkoutAnswer(checkoutPath);
  }

  const runSetup = setupTools.get(tool.name);

  return runSetup === undefined
    ? checkoutAnswer(checkoutPath, FINISH_SETUP_STEP)
    : runSetup({ caller, organization, product }, input);
}

async function runTool(tool: Tool, caller: McpCaller, input: unknown): Promise<ToolResult> {
  const {
    organizations: [first, ...others],
  } = await organizationService.listWithAccessAndLastOrganizationForUser(caller.user.id);

  if (first === undefined) {
    const runSetup = setupTools.get(tool.name);

    return (
      askForAnotherAccount(input) ??
      (runSetup === undefined
        ? checkoutAnswer(routes.onboarding, FINISH_SETUP_STEP)
        : runSetup({ caller, organization: null, product: null }, input))
    );
  }

  const choice = await chooseOrganization(tool, [first, ...others], input);

  if ("question" in choice) {
    return choice.question;
  }

  const { organization } = choice;
  const run = { caller, input, organization, tool };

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
  caller: McpCaller,
  input: unknown,
): Promise<CallToolResult> {
  try {
    return answerWith(await runTool(tool, caller, input));
  } catch (err) {
    if (err instanceof ToolError) {
      return refuseWith(err.code === "not_found" ? NOT_FOUND_MESSAGE : err.message);
    }

    if (err instanceof HTTPException && err.status === httpStatus.CONFLICT) {
      return refuseWith(CONFLICT_MESSAGE);
    }

    reportError(err, { extra: { tool: tool.name } });
    return refuseWith(UNEXPECTED_MESSAGE);
  }
}

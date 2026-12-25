import type { OrganizationWithViewerAccess, Product } from "@huglead/db";
import type { OnboardingStep } from "@huglead/shared/constants";
import { confirmSetupInput } from "../../engine/tools/confirm-setup.tool.js";
import type { ToolResult } from "../../engine/tools/define-tool.js";
import { organizationService, previewService, productService } from "../../services/index.js";
import type { PreviewStart, StartOutcome } from "../../services/preview.service.js";
import {
  CHANGED_MEANWHILE,
  currentSetup,
  customerConfirmation,
  describeSetup,
  previewConfirmation,
} from "./setup-answer.js";
import { type McpCaller, setupHandler } from "./setup-call.js";
import { setupStageOf } from "./setup-stage.js";

const NOTHING_TO_CONFIRM = "Nothing was started: there is nothing to confirm right now.";

const OUTDATED =
  "Nothing was started: this confirmation is not for what is stored now. Show the founder this answer and ask again.";

const NO_CUSTOMER_TODAY =
  "Huglead can't work out who to look for again today. Fill it in with the founder: target_titles and keywords matter most, with update_product.";

const NO_PREVIEW = "Huglead can't show leads before payment right now, so nothing was searched.";

interface Confirmed {
  caller: McpCaller;
  organization: OrganizationWithViewerAccess;
  product: Product;
}

interface Fallback {
  news: string;
  step: OnboardingStep;
}

function startOf({ caller, organization, product }: Confirmed): PreviewStart {
  return { ...caller, confirmed: product, organizationId: organization.id };
}

async function answerFor(
  outcome: StartOutcome<unknown>,
  { id: organizationId }: OrganizationWithViewerAccess,
  { news, step }: Fallback,
): Promise<ToolResult> {
  if (outcome.status === "started") {
    return describeSetup(await currentSetup(organizationId));
  }

  if (outcome.reason !== "limit_reached") {
    return describeSetup(await currentSetup(organizationId), CHANGED_MEANWHILE);
  }

  await productService.saveOnboardingStep(organizationId, { step });
  return describeSetup(await currentSetup(organizationId), news);
}

async function findCustomer(confirmed: Confirmed): Promise<ToolResult> {
  const { organization, product } = confirmed;
  await organizationService.nameAfterCompany(organization.id, product.name);
  const outcome = await previewService.startCustomer(startOf(confirmed));

  return answerFor(outcome, organization, { news: NO_CUSTOMER_TODAY, step: "titles" });
}

async function findLeads(confirmed: Confirmed): Promise<ToolResult> {
  const outcome = await previewService.startPreview(startOf(confirmed));

  return answerFor(outcome, confirmed.organization, { news: NO_PREVIEW, step: "payment" });
}

export const confirmSetup = setupHandler(confirmSetupInput, async (call, { confirmation }) => {
  const { caller, organization, product } = call;

  if (organization === null || product === null) {
    return describeSetup(call, NOTHING_TO_CONFIRM);
  }

  const confirmed = { caller, organization, product };

  switch (setupStageOf(product)) {
    case "profile_to_confirm":
      return confirmation === customerConfirmation(product)
        ? findCustomer(confirmed)
        : describeSetup(call, OUTDATED);
    case "targeting_to_confirm":
      return confirmation === previewConfirmation(product)
        ? findLeads(confirmed)
        : describeSetup(call, OUTDATED);
    case "profile_incomplete":
    case "no_product":
    case "payment":
    case "preview":
    case "working":
      return describeSetup(call, NOTHING_TO_CONFIRM);
  }
});

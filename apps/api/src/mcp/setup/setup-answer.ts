import { type Organization, type Product, repositories } from "@huglead/db";
import { routes } from "@huglead/shared/constants";
import {
  companyOf,
  targetingOf,
  wholeProfileOf,
} from "../../engine/profile/organization-product.js";
import type { ToolResult } from "../../engine/tools/define-tool.js";
import { env } from "../../env.js";
import { confirmationOf } from "./confirmation.js";
import { missingDetails, setupStageOf } from "./setup-stage.js";

const CHECK_AGAIN_SECONDS = 20;

export const PAY_STEP =
  "Give the founder the checkout link: only a person can pay, on that page. After they say they paid, call get_started. A payment can take a minute to show up, so look again before you say anything, and never ask them to pay twice.";

export const CHANGED_MEANWHILE =
  "Nothing was started, because the setup changed at the same moment. This is where it stands now.";

const ASK_FOR_WEBSITE =
  "Ask the founder for their company's website, then call set_product with it. If there is none, ask what the company sells, who it is for and why they choose it, then call set_product with only that description. The founder can follow along on setup_page, or do any step there.";

const HOW_TO_CHOOSE =
  "The founder chooses campaign_goal, `conversations` (get people talking before anything is offered) or `meetings` (ask for a call early), and tone, `professional`, `conversational` or `direct`.";

const PROFILE_STEP =
  "Show the founder this company profile and ask whether it is right. Correct it with update_product, which answers with a new confirmation. After they say yes, call confirm_setup with the confirmation, and Huglead works out who to look for.";

const TARGETING_STEP =
  "Show the founder everything under targeting, which is who Huglead will look for, and ask what to change. Correct it with update_product, which answers with a new confirmation. After they say yes, call confirm_setup with the confirmation, and Huglead looks for their first leads. That search runs once before they pay.";

const PAYMENT_MISSING = "This needs a plan. The setup is done, and only the payment is missing.";

const FINISH_SETUP_STEP =
  "This needs a plan, and the setup is not finished. Call get_started to go on with the setup, which ends with the first leads and the checkout link.";

const GO_THROUGH_STEP =
  "The setup is under way. Call get_product for what to go through with the founder next.";

export interface SetupState {
  organization: Pick<Organization, "id" | "slug"> | null;
  product: Product | null;
}

export async function currentSetup(organizationId: string): Promise<SetupState> {
  const [organization, product] = await Promise.all([
    repositories.organization.findById(organizationId),
    repositories.product.findByOrganizationId(organizationId),
  ]);

  return { organization, product };
}

export function checkoutUrl(organizationId: string): string {
  return `${env.APP_URL}${routes.onboardingPayment(organizationId)}`;
}

function confirmedContent(product: Product) {
  return { product_id: product.id, website: product.url, ...wholeProfileOf(product) };
}

export function customerConfirmation(product: Product): string {
  return confirmationOf("customer", confirmedContent(product));
}

export function previewConfirmation(product: Product): string {
  return confirmationOf("preview", confirmedContent(product));
}

function setupPage(organization: SetupState["organization"]): string {
  const page =
    organization === null ? routes.onboarding : routes.onboardingOrganization(organization.id);

  return `${env.APP_URL}${page}`;
}

export function setupHead({ organization, product }: SetupState) {
  return {
    ...(organization === null ? {} : { organization: organization.slug }),
    plan: "none",
    status: setupStageOf(product),
    setup_page: setupPage(organization),
    ...(product === null ? {} : { product_id: product.id, website: product.url }),
  };
}

function incompleteDetails(product: Product): ToolResult {
  const missing = missingDetails(product);
  const isUnread = product.url !== null && product.description === null;

  return {
    company: companyOf(product),
    missing,
    next_step: `${isUnread ? "The website did not say enough. " : ""}Still missing: ${missing.join(", ")}. Show the founder the company profile so far, ask what is wrong, and suggest a value for each missing detail from what they told you. Let them decide, then call update_product with everything at once. ${HOW_TO_CHOOSE} Never add a fact the founder did not confirm.`,
  };
}

function detailsOf(organizationId: string, product: Product): ToolResult {
  const stored = { company: companyOf(product), targeting: targetingOf(product) };

  switch (setupStageOf(product)) {
    case "no_product":
      return { next_step: ASK_FOR_WEBSITE };
    case "working":
      return {
        check_again_in_seconds: CHECK_AGAIN_SECONDS,
        next_step:
          product.description === null
            ? "Huglead is reading the website and writing the company profile, which takes about a minute. Tell the founder, then call get_product."
            : "Huglead is working out who to look for, which takes about half a minute. Tell the founder, then call get_product.",
      };
    case "profile_incomplete":
      return incompleteDetails(product);
    case "profile_to_confirm":
      return {
        company: stored.company,
        confirmation: customerConfirmation(product),
        next_step:
          product.onboardingStep === "customer"
            ? `Huglead could not work out who to look for this time, and the confirmation starts another try. ${PROFILE_STEP}`
            : PROFILE_STEP,
      };
    case "targeting_to_confirm":
      return {
        ...stored,
        confirmation: previewConfirmation(product),
        next_step: TARGETING_STEP,
      };
    case "preview":
      return {
        ...stored,
        checkout_url: checkoutUrl(organizationId),
        next_step: `Call list_leads for the first leads. ${PAY_STEP}`,
      };
    case "payment":
      return {
        ...stored,
        checkout_url: checkoutUrl(organizationId),
        next_step: `The setup is done, and Huglead starts looking for leads once the plan is active. ${PAY_STEP}`,
      };
  }
}

export function describeSetup(state: SetupState, news?: string): ToolResult {
  const { organization, product } = state;
  const { next_step: nextStep, ...details } =
    organization === null || product === null
      ? { next_step: ASK_FOR_WEBSITE }
      : detailsOf(organization.id, product);

  return {
    ...setupHead(state),
    ...details,
    next_step: news === undefined ? nextStep : `${news} ${nextStep}`,
  };
}

export function withNewSlug(answer: ToolResult, former: string): ToolResult {
  const { next_step: nextStep, organization } = answer;

  return typeof organization === "string" && organization !== former
    ? {
        ...answer,
        next_step: `The organization's slug changed to ${organization}, so name that from here on. ${nextStep}`,
      }
    : answer;
}

export function askToFinishSetup(state: SetupState): ToolResult {
  const { organization, product } = state;
  const stage = setupStageOf(product);

  return organization !== null && (stage === "payment" || stage === "preview")
    ? {
        plan: "none",
        checkout_url: checkoutUrl(organization.id),
        next_step: `${PAYMENT_MISSING} ${PAY_STEP}`,
      }
    : { plan: "none", checkout_url: setupPage(organization), next_step: FINISH_SETUP_STEP };
}

export function summarizeSetup(state: SetupState): ToolResult {
  const { organization } = state;
  const head = setupHead(state);

  switch (head.status) {
    case "profile_to_confirm":
    case "targeting_to_confirm":
    case "profile_incomplete":
      return { ...head, next_step: GO_THROUGH_STEP };
    case "preview":
      return {
        ...head,
        ...(organization === null ? {} : { checkout_url: checkoutUrl(organization.id) }),
        next_step: `Call list_leads for the first leads Huglead found. ${PAY_STEP}`,
      };
    case "no_product":
    case "payment":
    case "working":
      return describeSetup(state);
  }
}

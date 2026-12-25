import { isSetUp, type OrganizationWithViewerAccess, type Product } from "@huglead/db";
import { onboardingSteps } from "@huglead/shared/constants";
import { isBuildStalled } from "../../engine/profile/build-stalled.js";
import { hasCustomer } from "../../engine/profile/has-customer.js";
import { isOrganizationOwner } from "../../services/organization.service.js";

export type SetupStage =
  | "profile_to_confirm"
  | "targeting_to_confirm"
  | "profile_incomplete"
  | "no_product"
  | "payment"
  | "preview"
  | "working";

const stepOrder: readonly string[] = onboardingSteps;
const CHECKOUT_STEPS: ReadonlySet<string> = new Set(["address", "payment"]);

export function isOpenForSetup(
  { members: [viewer], subscription }: OrganizationWithViewerAccess,
  product: Product | null,
): boolean {
  return (
    subscription === null &&
    viewer !== undefined &&
    isOrganizationOwner(viewer.role) &&
    (product === null || !isSetUp(product))
  );
}

export function missingDetails(product: Product): string[] {
  const { campaignGoal, description, industry, keyFeatures, name, tone } = product;
  const isMissing = {
    name: name === "",
    description: description === null,
    industry: industry === null,
    key_features: keyFeatures.length === 0,
    campaign_goal: campaignGoal === null,
    tone: tone === null,
  };

  return Object.entries(isMissing).flatMap(([field, missing]) => (missing ? [field] : []));
}

export function setupStageOf(product: Product | null): SetupStage {
  if (product === null) {
    return "no_product";
  }

  const { onboardingStep, previewEndsAt, status } = product;

  if (previewEndsAt !== null) {
    return "preview";
  }

  if (onboardingStep === null) {
    return "no_product";
  }

  if (status === "building" && !isBuildStalled(product)) {
    return "working";
  }

  if (missingDetails(product).length > 0) {
    return "profile_incomplete";
  }

  if (CHECKOUT_STEPS.has(onboardingStep)) {
    return "payment";
  }

  const isPastCustomer = stepOrder.indexOf(onboardingStep) > stepOrder.indexOf("customer");
  return isPastCustomer || hasCustomer(product) ? "targeting_to_confirm" : "profile_to_confirm";
}

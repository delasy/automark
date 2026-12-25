import {
  authQueryParams,
  onboardingSteps,
  routes,
  type OnboardingStep,
} from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";

const CHECKOUT_STEPS: readonly OnboardingStep[] = ["address", "payment"];

export const onboardingQueryParams = {
  NEW: "new",
  ORGANIZATION: "organization",
  STEP: "step",
} as const;

type OnboardingProduct = Pick<
  ProductDto,
  | "campaignGoal"
  | "description"
  | "idealCustomer"
  | "industry"
  | "keyFeatures"
  | "keywordSuggestions"
  | "name"
  | "offer"
  | "onboardingStep"
  | "preview"
  | "status"
  | "tone"
>;

export interface OnboardingFacts {
  fillsInCustomer: boolean;
  hasAddress: boolean;
  product: OnboardingProduct | null;
}

type StepCheck = (facts: OnboardingFacts) => boolean;

function hasProfile(product: OnboardingProduct): boolean {
  return (
    product.name !== "" &&
    product.industry !== null &&
    product.description !== null &&
    product.keyFeatures.length > 0
  );
}

function hasGoals({ campaignGoal, tone }: OnboardingProduct): boolean {
  return campaignGoal !== null && tone !== null;
}

function isCustomerWritten({
  idealCustomer,
  keywordSuggestions,
  offer,
}: OnboardingProduct): boolean {
  return offer !== "" && idealCustomer !== "" && keywordSuggestions.length > 0;
}

export function hasPreview(product: OnboardingProduct | null): boolean {
  return product !== null && product.preview !== null;
}

function isPlanningPreview(product: OnboardingProduct): boolean {
  const { preview, status } = product;

  return (
    status === "building" &&
    (preview === "planning" || (preview === "started" && isCustomerWritten(product)))
  );
}

function isBuildingProfile(product: OnboardingProduct): boolean {
  return product.status === "building" && !isPlanningPreview(product);
}

export function hasWrittenCustomer(product: OnboardingProduct | null): boolean {
  return product !== null && !isBuildingProfile(product) && isCustomerWritten(product);
}

export function isWritingCustomer(product: OnboardingProduct | null): boolean {
  return (
    product !== null &&
    isBuildingProfile(product) &&
    hasProfile(product) &&
    hasGoals(product) &&
    !isCustomerWritten(product)
  );
}

export function isReadingWebsite(product: OnboardingProduct | null): boolean {
  return product !== null && isBuildingProfile(product) && !isWritingCustomer(product);
}

function isPastCustomer({ onboardingStep }: OnboardingProduct): boolean {
  return (
    onboardingStep !== null &&
    onboardingSteps.indexOf(onboardingStep) > onboardingSteps.indexOf("customer")
  );
}

function hasCustomer({ fillsInCustomer, product }: OnboardingFacts): boolean {
  return (
    product !== null && (fillsInCustomer || isPastCustomer(product) || hasWrittenCustomer(product))
  );
}

const isStepDone: Readonly<Partial<Record<OnboardingStep, StepCheck>>> = {
  website: ({ product }) =>
    product !== null && product.onboardingStep !== null && !isReadingWebsite(product),
  profile: ({ product }) => product !== null && hasProfile(product),
  goals: ({ product }) => product !== null && hasGoals(product),
  customer: hasCustomer,
  address: ({ hasAddress }) => hasAddress,
};

export function onboardingStepsOf(product: OnboardingProduct | null): readonly OnboardingStep[] {
  return product !== null && product.onboardingStep === null && product.offer !== ""
    ? CHECKOUT_STEPS
    : onboardingSteps;
}

export function readOnboardingStep(value: string | null): OnboardingStep | null {
  return onboardingSteps.find((step) => step === value) ?? null;
}

function cannotGoBackFrom(step: OnboardingStep, product: OnboardingProduct | null): boolean {
  return step === "leads" && product !== null && isPlanningPreview(product);
}

export function currentOnboardingStep(
  facts: OnboardingFacts,
  requested: OnboardingStep | null,
): OnboardingStep {
  const steps = onboardingStepsOf(facts.product);
  const furthest = steps.find((step) => isStepDone[step]?.(facts) === false) ?? "payment";
  const asked = requested ?? facts.product?.onboardingStep ?? furthest;
  const wanted = asked === "leads" && !hasPreview(facts.product) ? "review" : asked;
  const isReachable = steps.includes(wanted) && steps.indexOf(wanted) <= steps.indexOf(furthest);
  const step = isReachable ? wanted : furthest;

  if (cannotGoBackFrom("leads", facts.product) && steps.indexOf(step) < steps.indexOf("leads")) {
    return "leads";
  }

  return step === "customer" && hasCustomer(facts) ? "titles" : step;
}

export function storedStepToOpen(
  facts: OnboardingFacts,
  requested: OnboardingStep | null,
): OnboardingStep | null {
  const stored = facts.product?.onboardingStep ?? null;

  if (stored === null || requested === null) {
    return null;
  }

  const opened = currentOnboardingStep(facts, requested);
  const isCheckoutLink = CHECKOUT_STEPS.includes(requested) && opened !== "customer";

  return isCheckoutLink || currentOnboardingStep(facts, stored) === opened ? null : stored;
}

const isStepSkipped: Readonly<Partial<Record<OnboardingStep, StepCheck>>> = {
  customer: hasCustomer,
  leads: ({ product }) => !hasPreview(product),
  address: ({ hasAddress }) => hasAddress,
};

export function stepAfter(step: OnboardingStep, facts: OnboardingFacts): OnboardingStep {
  const steps = onboardingStepsOf(facts.product);
  const next = steps
    .slice(steps.indexOf(step) + 1)
    .find((candidate) => isStepSkipped[candidate]?.(facts) !== true);

  return next ?? step;
}

export function stepBefore(
  step: OnboardingStep,
  product: OnboardingProduct | null,
): OnboardingStep | null {
  if (cannotGoBackFrom(step, product)) {
    return null;
  }

  const steps = onboardingStepsOf(product);
  const previous = steps
    .slice(0, steps.indexOf(step))
    .findLast(
      (candidate) => candidate !== "customer" && (candidate !== "leads" || hasPreview(product)),
    );

  return previous ?? null;
}

export interface OnboardingLocation {
  organizationId: string;
  returnPath: string | null;
  step: OnboardingStep;
}

export function onboardingHref({ organizationId, returnPath, step }: OnboardingLocation): string {
  const params = new URLSearchParams({
    [onboardingQueryParams.ORGANIZATION]: organizationId,
    [onboardingQueryParams.STEP]: step,
    ...(returnPath === null ? {} : { [authQueryParams.RETURN_PATH]: returnPath }),
  });

  return `${routes.onboarding}?${params.toString()}`;
}

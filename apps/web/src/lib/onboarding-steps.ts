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
  | "status"
  | "tone"
>;

export interface OnboardingFacts {
  fillsInCustomer: boolean;
  hasAddress: boolean;
  product: OnboardingProduct | null;
}

type IsStepDone = (facts: OnboardingFacts) => boolean;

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

export function hasWrittenCustomer(product: OnboardingProduct | null): boolean {
  return product !== null && product.status !== "building" && isCustomerWritten(product);
}

export function isWritingCustomer(product: OnboardingProduct | null): boolean {
  return (
    product?.status === "building" &&
    hasProfile(product) &&
    hasGoals(product) &&
    !isCustomerWritten(product)
  );
}

export function isReadingWebsite(product: OnboardingProduct | null): boolean {
  return product?.status === "building" && !isWritingCustomer(product);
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

const isStepDone: Readonly<Partial<Record<OnboardingStep, IsStepDone>>> = {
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

export function currentOnboardingStep(
  facts: OnboardingFacts,
  requested: OnboardingStep | null,
): OnboardingStep {
  const steps = onboardingStepsOf(facts.product);
  const furthest = steps.find((step) => isStepDone[step]?.(facts) === false) ?? "payment";
  const wanted = requested ?? facts.product?.onboardingStep ?? furthest;
  const isReachable = steps.includes(wanted) && steps.indexOf(wanted) <= steps.indexOf(furthest);
  const step = isReachable ? wanted : furthest;

  return step === "customer" && hasCustomer(facts) ? "titles" : step;
}

export function stepAfter(step: OnboardingStep, facts: OnboardingFacts): OnboardingStep {
  const steps = onboardingStepsOf(facts.product);
  const next = steps[steps.indexOf(step) + 1] ?? step;

  if (next === "customer" && hasCustomer(facts)) {
    return "titles";
  }

  return next === "address" && facts.hasAddress ? "payment" : next;
}

export function stepBefore(
  step: OnboardingStep,
  product: OnboardingProduct | null,
): OnboardingStep | null {
  const steps = onboardingStepsOf(product);
  const previous = steps[steps.indexOf(step) - 1] ?? null;

  return previous === "customer" ? "goals" : previous;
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

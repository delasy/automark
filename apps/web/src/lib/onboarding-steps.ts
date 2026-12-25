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
  | "industry"
  | "keyFeatures"
  | "name"
  | "offer"
  | "onboardingStep"
  | "status"
  | "tone"
>;

export interface OnboardingFacts {
  hasAddress: boolean;
  product: OnboardingProduct | null;
}

type IsStepDone = (facts: OnboardingFacts) => boolean;

function hasProfile({ product }: OnboardingFacts): boolean {
  return (
    product !== null &&
    product.name !== "" &&
    product.industry !== null &&
    product.description !== null &&
    product.keyFeatures.length > 0
  );
}

const isStepDone: Readonly<Record<OnboardingStep, IsStepDone>> = {
  website: ({ product }) =>
    product !== null && product.onboardingStep !== null && product.status !== "building",
  profile: hasProfile,
  goals: ({ product }) =>
    product !== null && product.campaignGoal !== null && product.tone !== null,
  address: ({ hasAddress }) => hasAddress,
  payment: () => false,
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
  const furthest = steps.reduceRight<OnboardingStep>(
    (open, step) => (isStepDone[step](facts) ? open : step),
    "payment",
  );
  const wanted = requested ?? facts.product?.onboardingStep ?? furthest;
  const isReachable = steps.includes(wanted) && steps.indexOf(wanted) <= steps.indexOf(furthest);

  return isReachable ? wanted : furthest;
}

export function stepAfter(step: OnboardingStep, facts: OnboardingFacts): OnboardingStep {
  const steps = onboardingStepsOf(facts.product);
  const next = steps[steps.indexOf(step) + 1] ?? step;

  return next === "address" && facts.hasAddress ? "payment" : next;
}

export function stepBefore(
  step: OnboardingStep,
  product: OnboardingProduct | null,
): OnboardingStep | null {
  const steps = onboardingStepsOf(product);
  return steps[steps.indexOf(step) - 1] ?? null;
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

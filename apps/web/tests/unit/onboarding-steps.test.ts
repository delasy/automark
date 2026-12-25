import { onboardingSteps, type OnboardingStep } from "@huglead/shared/constants";
import { describe, expect, it } from "vitest";
import {
  currentOnboardingStep,
  onboardingHref,
  onboardingStepsOf,
  readOnboardingStep,
  stepAfter,
  stepBefore,
  type OnboardingFacts,
} from "../../src/lib/onboarding-steps";

type Product = NonNullable<OnboardingFacts["product"]>;

const DESCRIBED: Product = {
  campaignGoal: null,
  description: "Reminds late payers",
  industry: "Software",
  keyFeatures: ["Automatic reminders"],
  name: "Acme",
  offer: "Chases invoices",
  onboardingStep: "website",
  status: "ready",
  tone: null,
};
const WITH_GOALS: Product = { ...DESCRIBED, campaignGoal: "meetings", tone: "direct" };
const FINISHED: Product = { ...DESCRIBED, onboardingStep: null };

function facts(product: Product | null, hasAddress = false): OnboardingFacts {
  return { hasAddress, product };
}

function furthest(input: OnboardingFacts): OnboardingStep {
  return currentOnboardingStep(input, "payment");
}

describe("onboardingStepsOf", () => {
  it("asks only for the payment of a finished product", () => {
    expect(onboardingStepsOf(FINISHED)).toEqual(["address", "payment"]);
  });

  it.each<[string, Product | null]>([
    ["nothing yet", null],
    ["a product in onboarding", DESCRIBED],
    ["a product that onboarding never reached", { ...FINISHED, offer: "" }],
  ])("goes through every step with %s", (_case, product) => {
    expect(onboardingStepsOf(product)).toEqual(onboardingSteps);
  });
});

describe("currentOnboardingStep", () => {
  it.each<[string, OnboardingFacts, OnboardingStep]>([
    ["nothing", facts(null), "website"],
    ["only an address from the old onboarding", facts(null, true), "website"],
    ["a running analysis", facts({ ...WITH_GOALS, status: "building" }, true), "website"],
    ["an unfinished product without a step", facts({ ...FINISHED, offer: "" }), "website"],
    ["no name", facts({ ...WITH_GOALS, name: "" }), "profile"],
    ["no industry", facts({ ...WITH_GOALS, industry: null }), "profile"],
    ["no description", facts({ ...WITH_GOALS, description: null }), "profile"],
    ["no key feature", facts({ ...WITH_GOALS, keyFeatures: [] }), "profile"],
    ["no goal", facts({ ...WITH_GOALS, campaignGoal: null }), "goals"],
    ["no tone", facts({ ...WITH_GOALS, tone: null }), "goals"],
    ["no address", facts(WITH_GOALS), "address"],
    ["everything", facts(WITH_GOALS, true), "payment"],
    ["a finished product", facts(FINISHED), "address"],
    ["a finished product and an address", facts(FINISHED, true), "payment"],
  ])("lets nobody past the first open step: %s", (_case, input, step) => {
    expect(furthest(input)).toBe(step);
  });

  it("opens the requested step, else the saved one, else the furthest", () => {
    const saved = facts({ ...WITH_GOALS, onboardingStep: "goals" });

    expect(currentOnboardingStep(saved, "profile")).toBe("profile");
    expect(currentOnboardingStep(saved, null)).toBe("goals");
    expect(currentOnboardingStep(facts(FINISHED, true), null)).toBe("payment");
  });

  it("never sends a finished product back to a step it does not have", () => {
    expect(currentOnboardingStep(facts(FINISHED), "website")).toBe("address");
  });
});

describe("moving between the steps", () => {
  it("skips the address that is already saved, but goes back to it", () => {
    expect(stepAfter("website", facts(DESCRIBED))).toBe("profile");
    expect(stepAfter("goals", facts(WITH_GOALS))).toBe("address");
    expect(stepAfter("goals", facts(WITH_GOALS, true))).toBe("payment");
    expect(stepAfter("payment", facts(WITH_GOALS, true))).toBe("payment");
    expect(stepBefore("payment", WITH_GOALS)).toBe("address");
  });

  it("has nothing before the first step", () => {
    expect(stepBefore("website", null)).toBeNull();
    expect(stepBefore("address", FINISHED)).toBeNull();
  });
});

describe("the step in the address", () => {
  it("reads back what it wrote, and keeps where the person was going", () => {
    const href = onboardingHref({
      organizationId: "org 1",
      returnPath: "/acme/leads",
      step: "goals",
    });
    const { pathname, searchParams } = new URL(href, "https://huglead.com");

    expect(pathname).toBe("/onboarding");
    expect(Object.fromEntries(searchParams)).toEqual({
      next: "/acme/leads",
      organization: "org 1",
      step: "goals",
    });
    expect(readOnboardingStep(searchParams.get("step"))).toBe("goals");
  });

  it("leaves out a missing return path, and ignores an unknown step", () => {
    const href = onboardingHref({ organizationId: "org", returnPath: null, step: "website" });

    expect(href).not.toContain("next=");
    expect(readOnboardingStep("language")).toBeNull();
    expect(readOnboardingStep(null)).toBeNull();
  });
});

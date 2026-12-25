import { onboardingSteps, type OnboardingStep } from "@huglead/shared/constants";
import { describe, expect, it } from "vitest";
import {
  currentOnboardingStep,
  hasWrittenCustomer,
  isReadingWebsite,
  isWritingCustomer,
  onboardingHref,
  onboardingStepsOf,
  readOnboardingStep,
  stepAfter,
  stepBefore,
  storedStepToOpen,
  type OnboardingFacts,
} from "../../src/lib/onboarding-steps";

type Product = NonNullable<OnboardingFacts["product"]>;

const DESCRIBED: Product = {
  campaignGoal: null,
  description: "Reminds late payers",
  idealCustomer: "",
  industry: "Software",
  keyFeatures: ["Automatic reminders"],
  keywordSuggestions: [],
  name: "Acme",
  offer: "",
  onboardingStep: "website",
  preview: null,
  status: "ready",
  tone: null,
};
const WITH_GOALS: Product = { ...DESCRIBED, campaignGoal: "meetings", tone: "direct" };
const WRITTEN: Product = {
  ...WITH_GOALS,
  idealCustomer: "Owners of small firms",
  keywordSuggestions: ["late payment"],
  offer: "Chases invoices",
};
const AT_TITLES: Product = { ...WITH_GOALS, onboardingStep: "titles" };
const READING_WEBSITE: Product = {
  ...WITH_GOALS,
  description: null,
  industry: null,
  keyFeatures: [],
  status: "building",
};
const WRITING_CUSTOMER: Product = { ...WITH_GOALS, onboardingStep: "customer", status: "building" };
const PLANNING: Product = { ...WRITTEN, preview: "planning", status: "building" };
const PREVIEWED: Product = { ...WRITTEN, preview: "started" };
const PLANNING_LATE: Product = { ...PREVIEWED, status: "building" };
const READING_AGAIN: Product = { ...READING_WEBSITE, preview: "started" };
const FINISHED: Product = { ...DESCRIBED, offer: "Chases invoices", onboardingStep: null };

const TARGETING_STEPS = [
  "titles",
  "companies",
  "exclusions",
  "signals",
  "keywords",
  "competitors",
  "review",
] as const;

function facts(product: Product | null, hasAddress = false): OnboardingFacts {
  return { fillsInCustomer: false, hasAddress, product };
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
    ["a running analysis of the website", facts(READING_WEBSITE, true), "website"],
    ["an unfinished product without a step", facts({ ...FINISHED, offer: "" }), "website"],
    ["no name", facts({ ...WITH_GOALS, name: "" }), "profile"],
    ["no industry", facts({ ...WITH_GOALS, industry: null }), "profile"],
    ["no description", facts({ ...WITH_GOALS, description: null }), "profile"],
    ["no key feature", facts({ ...WITH_GOALS, keyFeatures: [] }), "profile"],
    ["no goal", facts({ ...WITH_GOALS, campaignGoal: null }), "goals"],
    ["no tone", facts({ ...WITH_GOALS, tone: null }), "goals"],
    ["no ideal customer", facts(WITH_GOALS, true), "customer"],
    ["an ideal customer being written", facts(WRITING_CUSTOMER, true), "customer"],
    ["no offer", facts({ ...WRITTEN, offer: "" }, true), "customer"],
    ["no keyword suggestions", facts({ ...WRITTEN, keywordSuggestions: [] }, true), "customer"],
    ["no address", facts(WRITTEN), "address"],
    ["no address after choosing by hand", facts(AT_TITLES), "address"],
    ["everything", facts(WRITTEN, true), "payment"],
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

  it.each(onboardingSteps.slice(0, onboardingSteps.indexOf("address")))(
    "never sends a finished product back to the %s step, which it does not have",
    (step) => {
      expect(currentOnboardingStep(facts(FINISHED), step)).toBe("address");
      expect(currentOnboardingStep(facts(FINISHED, true), step)).toBe("payment");
    },
  );

  it("leaves everyone who was already paying where they were, also without an ideal customer", () => {
    const atAddress = { ...WITH_GOALS, onboardingStep: "address" } as const;
    const atPayment = { ...WITH_GOALS, onboardingStep: "payment" } as const;

    expect(currentOnboardingStep(facts(atAddress), null)).toBe("address");
    expect(currentOnboardingStep(facts(atPayment, true), null)).toBe("payment");
    expect(currentOnboardingStep(facts(atPayment), null)).toBe("address");
  });

  it("goes on to the job titles once the ideal customer is written or chosen by hand", () => {
    expect(currentOnboardingStep(facts(WRITING_CUSTOMER), "customer")).toBe("customer");
    expect(
      currentOnboardingStep(facts({ ...WRITTEN, onboardingStep: "customer" }), "customer"),
    ).toBe("titles");
    expect(currentOnboardingStep(facts(AT_TITLES), "customer")).toBe("titles");
  });

  it.each(TARGETING_STEPS)(
    "opens the %s step again after a reload, and asks nothing of it",
    (step) => {
      const saved = facts({ ...WITH_GOALS, onboardingStep: step });

      expect(currentOnboardingStep(saved, null)).toBe(step);
      expect(currentOnboardingStep(saved, "payment")).toBe("address");
    },
  );
});

describe("storedStepToOpen", () => {
  const at = (onboardingStep: OnboardingStep, product = WRITTEN) =>
    facts({ ...product, onboardingStep });

  it.each<[string, OnboardingFacts, OnboardingStep | null, OnboardingStep | null]>([
    [
      "an old address while the ideal customer is written",
      facts(WRITING_CUSTOMER),
      "website",
      "customer",
    ],
    ["an old address behind the leads", at("leads", PREVIEWED), "profile", "leads"],
    ["an address past what was cleared", at("goals", WITH_GOALS), "titles", "goals"],
    ["a checkout link past what was cleared", at("goals", WITH_GOALS), "payment", "goals"],
    ["the same step", at("titles"), "titles", null],
    ["two addresses of one step", at("customer"), "titles", null],
    ["a checkout link", at("leads", PREVIEWED), "payment", null],
    ["no step in the address", at("titles"), null, null],
    ["nothing stored", facts(null), "goals", null],
    ["a finished product", facts(FINISHED), "website", null],
  ])("opens the stored step or none: %s", (_case, input, requested, step) => {
    expect(storedStepToOpen(input, requested)).toBe(step);
  });
});

describe("the job that is running", () => {
  it.each<[string, Product | null, boolean, boolean]>([
    ["nothing yet", null, false, false],
    ["nothing running", WITH_GOALS, false, false],
    ["the website being read", READING_WEBSITE, true, false],
    ["the website being read before the goals", { ...DESCRIBED, status: "building" }, true, false],
    ["the website being read again", { ...WRITTEN, status: "building" }, true, false],
    ["the ideal customer being written", WRITING_CUSTOMER, false, true],
    ["the preview being planned", PLANNING, false, false],
    ["the preview being planned by hand", { ...PLANNING, offer: "" }, false, false],
    ["the preview planned for longer than it searches", PLANNING_LATE, false, false],
    ["the website being read after a preview", READING_AGAIN, true, false],
    [
      "the ideal customer being written after a preview",
      { ...WRITING_CUSTOMER, preview: "started" },
      false,
      true,
    ],
  ])("tells the two jobs apart: %s", (_case, product, isReading, isWriting) => {
    expect(isReadingWebsite(product)).toBe(isReading);
    expect(isWritingCustomer(product)).toBe(isWriting);
  });
});

describe("hasWrittenCustomer", () => {
  it.each<[string, Product | null, boolean]>([
    ["nothing yet", null, false],
    ["a person who fills it in alone", AT_TITLES, false],
    ["a job that is still running", { ...WRITTEN, status: "building" }, false],
    ["a written customer", WRITTEN, true],
    ["a preview being planned", PLANNING, true],
  ])("tells whether more keywords can be suggested: %s", (_case, product, isWritten) => {
    expect(hasWrittenCustomer(product)).toBe(isWritten);
  });
});

describe("the leads before payment", () => {
  it.each([PLANNING, PLANNING_LATE, PREVIEWED])(
    "come between the review and the payment once a preview was started",
    (product) => {
      expect(currentOnboardingStep(facts(product), "leads")).toBe("leads");
      expect(currentOnboardingStep(facts({ ...product, onboardingStep: "leads" }), null)).toBe(
        "leads",
      );
      expect(furthest(facts(product))).toBe("address");
      expect(stepAfter("review", facts(product, true))).toBe("leads");
      expect(stepAfter("leads", facts(product))).toBe("address");
      expect(stepAfter("leads", facts(product, true))).toBe("payment");
      expect(stepBefore("address", product)).toBe("leads");
    },
  );

  it.each([PLANNING, PLANNING_LATE])(
    "keep the steps before them closed while the search is planned, which refuses every change",
    (product) => {
      expect(currentOnboardingStep(facts(product), "review")).toBe("leads");
      expect(currentOnboardingStep(facts(product), "website")).toBe("leads");
      expect(currentOnboardingStep(facts(product), "address")).toBe("address");
      expect(stepBefore("leads", product)).toBeNull();
    },
  );

  it("open them again once it is planned", () => {
    expect(currentOnboardingStep(facts(PREVIEWED), "review")).toBe("review");
    expect(stepBefore("leads", PREVIEWED)).toBe("review");
  });

  it("cannot be opened without a preview, which leads to the review instead", () => {
    expect(currentOnboardingStep(facts(WRITTEN, true), "leads")).toBe("review");
    expect(currentOnboardingStep(facts(WITH_GOALS), "leads")).toBe("customer");
    expect(currentOnboardingStep(facts(FINISHED), "leads")).toBe("address");
    expect(stepAfter("leads", facts(WRITTEN))).toBe("address");
  });
});

describe("moving between the steps", () => {
  it("skips the address that is already saved, but goes back to it", () => {
    expect(stepAfter("website", facts(DESCRIBED))).toBe("profile");
    expect(stepAfter("review", facts(WRITTEN))).toBe("address");
    expect(stepAfter("review", facts(WRITTEN, true))).toBe("payment");
    expect(stepAfter("payment", facts(WRITTEN, true))).toBe("payment");
    expect(stepBefore("payment", WRITTEN)).toBe("address");
    expect(stepBefore("address", WRITTEN)).toBe("review");
  });

  it("goes through every choice in order, and back the same way", () => {
    const [first, ...others] = TARGETING_STEPS;
    let step: OnboardingStep = first;

    for (const next of others) {
      expect(stepAfter(step, facts(WRITTEN, true))).toBe(next);
      expect(stepBefore(next, WRITTEN)).toBe(step);
      step = next;
    }
  });

  it("shows the loading screen only while there is no ideal customer, and never on the way back", () => {
    expect(stepAfter("goals", facts(WITH_GOALS))).toBe("customer");
    expect(stepAfter("goals", facts(WRITTEN))).toBe("titles");
    expect(stepAfter("customer", facts(WRITTEN))).toBe("titles");
    expect(stepBefore("titles", WRITTEN)).toBe("goals");
    expect(stepBefore("customer", WRITING_CUSTOMER)).toBe("goals");
  });

  it("asks nobody again who fills in the ideal customer without help", () => {
    const atGoals = { ...facts(WITH_GOALS), fillsInCustomer: true };

    expect(stepAfter("goals", atGoals)).toBe("titles");
    expect(currentOnboardingStep(atGoals, "customer")).toBe("titles");
    expect(currentOnboardingStep(atGoals, "exclusions")).toBe("exclusions");
    expect(currentOnboardingStep({ ...facts(null), fillsInCustomer: true }, "customer")).toBe(
      "website",
    );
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

// @vitest-environment happy-dom
import type { OnboardingStep } from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";
import { act, createElement, StrictMode, useEffect, useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useStartCustomer } from "../../src/hooks/useCustomerJob";
import { useOnboardingStep } from "../../src/hooks/useOnboardingStep";
import { useSaveOnboardingStep } from "../../src/hooks/useSaveOnboardingStep";
import { mount, unmountAll } from "../support/dom";
import { createProductApi, ORGANIZATION_ID, useStoredProduct } from "../support/product-api";
import { productFixture } from "../support/product-fixture";

vi.mock("../../src/env/client", () => ({
  clientEnv: { NEXT_PUBLIC_API_URL: "https://api.huglead.test" },
}));

const { listeners } = vi.hoisted(() => ({ listeners: new Set<() => void>() }));

vi.mock("next/navigation", () => ({
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(
        (notify) => {
          listeners.add(notify);
          return () => listeners.delete(notify);
        },
        () => window.location.search,
      ),
    ),
}));

const SAVE_STEP = "PUT onboarding-step";
const START_CUSTOMER = "POST customer";
const DESCRIBED = productFixture({
  campaignGoal: "meetings",
  description: "Reminds late payers",
  industry: "Software",
  keyFeatures: ["Automatic reminders"],
  name: "Acme",
  onboardingStep: "profile",
  status: "ready",
  tone: "direct",
});
const TARGETED: ProductDto = {
  ...DESCRIBED,
  idealCustomer: "Studio owners",
  keywordSuggestions: ["unpaid invoices"],
  offer: "Reminds late payers",
  onboardingStep: "titles",
};

const onFollowed = vi.fn<(left: OnboardingStep) => void>();

let page: ReturnType<typeof useOnboardingStep>;
let saveStep: (step: OnboardingStep) => void;
let startCustomer: () => void;
const shown: OnboardingStep[] = [];

function Screen() {
  const { mutate } = useSaveOnboardingStep();
  page = useOnboardingStep({
    facts: { fillsInCustomer: false, hasAddress: false, product: useStoredProduct() },
    onFollowed,
    organizationId: ORGANIZATION_ID,
    returnPath: null,
  });
  saveStep = (step) => mutate({ organizationId: ORGANIZATION_ID, step });
  startCustomer = useStartCustomer(ORGANIZATION_ID).mutate;

  const { step } = page;

  useEffect(() => {
    shown.push(step);
  }, [step]);

  return null;
}

function openAt(
  step: OnboardingStep,
  product: ProductDto,
  answers: Parameters<typeof createProductApi>[1] = {},
) {
  window.history.replaceState(null, "", `/onboarding?organization=${ORGANIZATION_ID}&step=${step}`);
  const api = createProductApi(product, answers);
  mount(createElement(StrictMode, null, createElement(api.Provider, null, createElement(Screen))));

  return api;
}

function run(action: () => void = () => undefined): Promise<void> {
  return act(async () => {
    action();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

function stepInAddress(): string | null {
  return new URLSearchParams(window.location.search).get("step");
}

beforeEach(() => {
  shown.length = 0;

  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...input) => {
      original(...input);
      queueMicrotask(() => listeners.forEach((notify) => notify()));
    });
  }
});

afterEach(() => {
  unmountAll();
  onFollowed.mockReset();
  vi.restoreAllMocks();
});

describe("useOnboardingStep", () => {
  it("moves along when somebody else moves the setup on, and says which step was left", async () => {
    const api = openAt("profile", DESCRIBED);

    await api.store({ ...DESCRIBED, onboardingStep: "customer", status: "building" });
    await run();

    expect(page.step).toBe("customer");
    expect(stepInAddress()).toBe("customer");
    expect(onFollowed.mock.calls.at(-1)).toEqual(["profile"]);
  });

  it("goes back with it, and never passes a step that would start work", async () => {
    const api = openAt("titles", TARGETED);
    shown.length = 0;

    await api.store({
      ...TARGETED,
      idealCustomer: "",
      offer: "",
      onboardingStep: "goals",
    });
    await run();

    expect(shown).toEqual(["goals"]);
    expect(stepInAddress()).toBe("goals");
  });

  it("stays where the person is when only the stored profile changes", async () => {
    const atGoals: ProductDto = { ...DESCRIBED, onboardingStep: "goals" };
    const api = openAt("goals", atGoals);

    await api.store({ ...atGoals, industry: "Finance" });
    await run();

    expect(page.step).toBe("goals");
    expect(onFollowed).not.toHaveBeenCalled();
  });

  it("does not follow the steps this page saves itself, however fast they come", async () => {
    const answers: Array<() => void> = [];
    openAt("profile", DESCRIBED, {
      [SAVE_STEP]: () => new Promise((resolve) => answers.push(() => resolve({}))),
    });

    await run(() => {
      page.goTo("goals");
      saveStep("goals");
    });
    await run(() => {
      page.goTo("profile");
      saveStep("profile");
    });
    await run(() => answers.shift()?.());
    expect(page.step).toBe("profile");
    await run(() => answers.shift()?.());

    expect(page.step).toBe("profile");
    expect(onFollowed).not.toHaveBeenCalled();
  });

  it("ignores its own step when it is stored after the person has moved on", async () => {
    openAt("profile", DESCRIBED, { [SAVE_STEP]: () => Promise.resolve({}) });

    await run(() => {
      saveStep("goals");
      page.goTo("profile");
    });

    expect(page.step).toBe("profile");
    expect(onFollowed).not.toHaveBeenCalled();
  });

  it("keeps the person's place when saving the step fails, and follows the next change", async () => {
    const api = openAt("profile", DESCRIBED);

    await run(() => {
      page.goTo("goals");
      saveStep("goals");
    });
    expect(page.step).toBe("goals");

    await api.store({ ...TARGETED, onboardingStep: "leads", preview: "started" });
    await run();
    expect(page.step).toBe("leads");
    expect(onFollowed.mock.calls.at(-1)).toEqual(["goals"]);
  });

  it("does not follow a start of its own that is answered after the person went back", async () => {
    let answerStart: (value: unknown) => void = () => undefined;
    const api = openAt("goals", DESCRIBED, {
      [SAVE_STEP]: () => Promise.resolve({}),
      [START_CUSTOMER]: () => new Promise((resolve) => (answerStart = resolve)),
    });

    await run(() => {
      page.goTo("customer");
      startCustomer();
      saveStep("customer");
    });
    expect(page).toMatchObject({ isLed: false, step: "customer" });

    await run(() => page.goTo("goals"));
    await run(() =>
      answerStart({
        product: { ...DESCRIBED, onboardingStep: "customer", status: "building" },
        status: "started",
      }),
    );
    expect(page.step).toBe("goals");
    await run(() => saveStep("goals"));

    expect(page.step).toBe("goals");
    expect(onFollowed).not.toHaveBeenCalled();
    expect(api.names()).toEqual([START_CUSTOMER, SAVE_STEP, SAVE_STEP]);
    expect(api.calls.at(-1)?.body).toEqual({ seen: "customer", step: "goals" });
  });

  it("opens the stored step instead of an old address, without a new entry in the history", async () => {
    const before = window.history.length;
    openAt("website", { ...DESCRIBED, onboardingStep: "customer", status: "building" });
    await run();

    expect(page).toMatchObject({ isLed: true, step: "customer" });
    expect(new Set(shown)).toEqual(new Set(["customer"]));
    expect(stepInAddress()).toBe("customer");
    expect(window.history.length).toBe(before);
    expect(onFollowed).not.toHaveBeenCalled();
  });

  it("tells whether the person came to a step, also through the browser's history", async () => {
    const api = openAt("goals", { ...DESCRIBED, onboardingStep: "goals" });
    expect(page.isLed).toBe(true);
    await run(() => page.goTo("customer"));
    await run(() => page.goTo("goals"));
    await run(() => {
      window.history.replaceState(null, "", window.location.href.replace("goals", "customer"));
    });
    expect(page).toMatchObject({ isLed: false, step: "customer" });
    await run(() => page.goTo("goals"));

    await api.store({ ...DESCRIBED, onboardingStep: "customer" });
    await run();

    expect(page).toMatchObject({ isLed: true, step: "customer" });
  });

  it("lets the person go elsewhere after it moved along", async () => {
    const api = openAt("profile", TARGETED);
    await api.store({ ...TARGETED, onboardingStep: "leads", preview: "started" });
    await run();

    await run(() => page.goTo("review"));

    expect(page.step).toBe("review");
    expect(stepInAddress()).toBe("review");
  });
});

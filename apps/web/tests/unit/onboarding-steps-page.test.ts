// @vitest-environment happy-dom
import type { OrganizationDto, ProductDto } from "@huglead/shared/dtos";
import { act, createElement, useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OnboardingSteps } from "../../src/components/organizations/OnboardingSteps";
import type { OnboardingStart } from "../../src/hooks/useOnboardingStart";
import { buttonNamed, click, mount, unmountAll } from "../support/dom";
import { leadPreviewFixture } from "../support/lead-preview-fixture";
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

const NO_PREVIEW = "We can't show you leads before you pay";
const REVIEWED = productFixture({
  campaignGoal: "meetings",
  description: "Reminds late payers",
  idealCustomer: "Studio owners",
  industry: "Software",
  keyFeatures: ["Automatic reminders"],
  keywords: ["unpaid invoices"],
  keywordSuggestions: ["unpaid invoices"],
  name: "Acme",
  offer: "Reminds late payers",
  onboardingStep: "review",
  status: "ready",
  tone: "direct",
});
const PREVIEWED: ProductDto = { ...REVIEWED, onboardingStep: "leads", preview: "started" };
const FAILED_PREVIEW = leadPreviewFixture({
  retryAt: "2026-01-01T00:00:00.000Z",
  status: "failed",
});
const ORGANIZATION: OrganizationDto = {
  accessState: "restricted",
  createdAt: "2026-01-01T00:00:00.000Z",
  id: ORGANIZATION_ID,
  logoUrl: null,
  name: "Acme",
  onboardingRequired: true,
  slug: "acme",
  viewerRole: "owner",
};
const START: OnboardingStart = {
  analyze: vi.fn(),
  analyzing: false,
  fillIn: vi.fn(),
  filledIn: false,
  handedOver: false,
  handOver: vi.fn(),
  pending: false,
  refusal: null,
  website: null,
};

function Page() {
  return createElement(OnboardingSteps, {
    address: null,
    onActivationPending: vi.fn(),
    organization: ORGANIZATION,
    product: useStoredProduct(),
    returnPath: null,
    start: START,
  });
}

function openPage(product: ProductDto, startPreview: () => Promise<unknown>) {
  const { onboardingStep: step } = product;
  window.history.replaceState(null, "", `/onboarding?step=${step ?? ""}`);
  const api = createProductApi(product, {
    "GET preview": () => Promise.resolve(FAILED_PREVIEW),
    "POST preview": startPreview,
  });
  mount(createElement(api.Provider, null, createElement(Page)));

  return api;
}

function settle(): Promise<void> {
  return act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

async function choose(name: string): Promise<void> {
  click(buttonNamed(name));
  await settle();
}

function heading(): string | undefined {
  return document.querySelector("h2")?.textContent;
}

beforeEach(() => {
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
  vi.restoreAllMocks();
});

describe("the notice that there are no leads before paying", () => {
  it("goes away once the start that seemed to fail turns out to have worked", async () => {
    const api = openPage(REVIEWED, () => Promise.resolve(undefined));
    await choose("Confirm and preview leads");
    expect(heading()).toBe("Billing address");
    expect(document.body.textContent).toContain(NO_PREVIEW);

    await api.store(PREVIEWED);
    await settle();
    expect(heading()).toBe("We couldn't search for leads");
    await choose("Continue to payment");

    expect(heading()).toBe("Billing address");
    expect(document.body.textContent).not.toContain(NO_PREVIEW);
  });

  it("stays when a second search is refused", async () => {
    openPage(PREVIEWED, () => Promise.resolve({ status: "refused" }));
    await settle();
    await choose("Try again");

    expect(heading()).toBe("Billing address");
    expect(document.body.textContent).toContain(NO_PREVIEW);
  });
});

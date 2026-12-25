// @vitest-environment happy-dom
import type { ProductDto } from "@huglead/shared/dtos";
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useOnboardingForms, type OnboardingForms } from "../../src/hooks/useOnboardingForms";
import { mount, unmountAll } from "../support/dom";
import { createProductApi, ORGANIZATION_ID, useStoredProduct } from "../support/product-api";
import { productFixture } from "../support/product-fixture";

const PRODUCT = productFixture({
  description: "Reminds late payers",
  industry: "Software",
  keyFeatures: ["Automatic reminders"],
  name: "Acme",
  onboardingStep: "profile",
  status: "ready",
});

let forms: OnboardingForms;

vi.mock("../../src/env/client", () => ({
  clientEnv: { NEXT_PUBLIC_API_URL: "https://api.huglead.test" },
}));

function Screen() {
  forms = useOnboardingForms({ organizationId: ORGANIZATION_ID, product: useStoredProduct() });
  return null;
}

function openForms(product: ProductDto = PRODUCT) {
  const api = createProductApi(product, {});
  mount(createElement(api.Provider, null, createElement(Screen)));

  return api;
}

function typeDescription(description: string): void {
  act(() => {
    forms.profile.form.register("description");
    forms.profile.form.setValue("description", description, { shouldDirty: true });
  });
}

afterEach(unmountAll);

describe("useOnboardingForms", () => {
  it("shows what an agent stored, and keeps what the person is typing", async () => {
    const api = openForms();
    expect(forms.profile.isEdited).toBe(false);
    typeDescription("Reminds late payers kindly");

    await api.store({ ...PRODUCT, description: "Chases invoices", industry: "Finance" });

    expect(forms.profile.form.getValues()).toMatchObject({
      description: "Reminds late payers kindly",
      industry: "Finance",
    });
    expect(forms.profile.isEdited).toBe(true);
    expect(forms.goals.isEdited).toBe(false);
  });

  it("takes over what was stored once the person saved", async () => {
    const api = openForms();
    typeDescription("  Reminds late payers kindly ");
    await api.store({ ...PRODUCT, description: "Reminds late payers kindly" });

    act(() => forms.profile.takeSaved());
    expect(forms.profile.form.getValues("description")).toBe("Reminds late payers kindly");
    expect(forms.profile.isEdited).toBe(false);

    await api.store({ ...PRODUCT, description: "Chases invoices" });
    expect(forms.profile.form.getValues("description")).toBe("Chases invoices");
  });

  it("drops what was typed about a company whose website is replaced", async () => {
    const api = openForms();
    typeDescription("Reminds late payers kindly");

    await api.store({ ...PRODUCT, description: null, industry: null, status: "building" });
    await api.store({ ...PRODUCT, description: "We draw logos", name: "Fern & Co" });

    expect(forms.profile.form.getValues()).toMatchObject({
      description: "We draw logos",
      name: "Fern & Co",
    });
    expect(forms.profile.isEdited).toBe(false);
  });
});

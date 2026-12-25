// @vitest-environment happy-dom
import type { OrganizationDto, ProductDto } from "@huglead/shared/dtos";
import { UpdateProductBodySchema } from "@huglead/shared/validators";
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CompanyProfileForm } from "../../src/components/organizations/profile/CompanyProfileForm";
import { hasUnsavedChanges, unsavedChangesStore } from "../../src/lib/unsaved-changes";
import { ActiveOrganizationProvider } from "../../src/providers/ActiveOrganizationProvider";
import { buttonNamed, mount, typeInto, unmountAll } from "../support/dom";
import { createProductApi, ORGANIZATION_ID, useStoredProduct } from "../support/product-api";
import { productFixture } from "../support/product-fixture";

vi.mock("../../src/env/client", () => ({
  clientEnv: { NEXT_PUBLIC_API_URL: "https://api.huglead.test" },
}));

const toast = vi.hoisted(() => ({
  error: vi.fn<(text: string) => void>(),
  success: vi.fn<(text: string) => void>(),
}));

vi.mock("sonner", () => ({ toast }));

const ORGANIZATION: OrganizationDto = {
  accessState: "normal",
  createdAt: "2026-01-01T00:00:00.000Z",
  id: ORGANIZATION_ID,
  logoUrl: null,
  name: "Acme",
  onboardingRequired: false,
  slug: "acme",
  viewerRole: "owner",
};

const PRODUCT = productFixture({
  description: "Reminds late payers.",
  industry: "Software",
  keyFeatures: ["Reminders"],
  name: "Acme",
  status: "ready",
  website: "https://www.acme.example",
});

const DRAFT = {
  description: "Reminds late payers for small studios.",
  industry: "Design",
  keyFeatures: ["Automatic reminders"],
  socialProof: ["500 studios"],
};

const DESCRIPTION = "company-description";
const NAME = "company-name";
const WRITE = "Write it from my website";

type Answers = Parameters<typeof createProductApi>[1];

function Settings() {
  const product = useStoredProduct();

  return product === null
    ? null
    : createElement(CompanyProfileForm, {
        canManage: true,
        isLapsed: false,
        organizationId: ORGANIZATION_ID,
        product,
      });
}

function openSettings(answers: Answers, product: ProductDto = PRODUCT) {
  const api = createProductApi(product, answers);
  const page = createElement(ActiveOrganizationProvider, {
    children: createElement(Settings),
    organization: ORGANIZATION,
  });
  mount(createElement(api.Provider, null, page));

  return api;
}

function field(id: string): HTMLInputElement | HTMLTextAreaElement {
  const found = document.getElementById(id);

  if (found instanceof HTMLInputElement || found instanceof HTMLTextAreaElement) {
    return found;
  }

  throw new Error(`No field "${id}"`);
}

function pageText(): string {
  return document.body.textContent;
}

function isUnsaved(): boolean {
  return hasUnsavedChanges(unsavedChangesStore.getState());
}

async function press(name: string): Promise<void> {
  await act(async () => {
    buttonNamed(name).click();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

function saved(body: unknown): Promise<unknown> {
  return Promise.resolve({ ...PRODUCT, ...UpdateProductBodySchema.parse(body) });
}

afterEach(() => {
  unmountAll();
  vi.clearAllMocks();
});

describe("CompanyProfileForm", () => {
  it("saves only what changed, and has nothing left to save after that", async () => {
    const api = openSettings({ "PATCH product": saved });
    expect(buttonNamed("Save").disabled).toBe(true);
    typeInto(field(NAME), "Acme Next ");
    expect(isUnsaved()).toBe(true);

    await press("Save");

    expect(api.calls).toEqual([{ body: { name: "Acme Next" }, name: "PATCH product" }]);
    expect(toast.success).toHaveBeenCalledWith("Saved");
    expect(buttonNamed("Save").disabled).toBe(true);
    expect(isUnsaved()).toBe(false);
  });

  it("keeps the text after a failed save, and says so", async () => {
    openSettings({});
    typeInto(field(DESCRIPTION), "Reminds everyone.");
    expect(pageText()).toContain("plans the searches again");

    await press("Save");

    expect(toast.error).toHaveBeenCalledOnce();
    expect(toast.success).not.toHaveBeenCalled();
    expect(field(DESCRIPTION).value).toBe("Reminds everyone.");
    expect(buttonNamed("Save").disabled).toBe(false);
    expect(isUnsaved()).toBe(true);
  });

  it("takes over what was saved elsewhere, but not in the field being typed in", async () => {
    const api = openSettings({});
    typeInto(field(DESCRIPTION), "Reminds everyone.");

    await api.store({ ...PRODUCT, description: "Written elsewhere.", name: "Acme Ltd" });

    expect(field(DESCRIPTION).value).toBe("Reminds everyone.");
    expect(field(NAME).value).toBe("Acme Ltd");
  });

  it("fills in a draft without saving it, locks the fields meanwhile, and undoes it", async () => {
    let answer: (draft: unknown) => void = () => undefined;
    const api = openSettings({
      "POST profile-draft": () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    });
    typeInto(field(DESCRIPTION), "Reminds everyone.");
    typeInto(field(NAME), "Acme Next");

    await press(WRITE);
    expect(field(DESCRIPTION).matches(":disabled")).toBe(true);
    expect(pageText()).toContain("Reading acme.example");
    await act(async () => {
      answer({ draft: DRAFT, status: "written" });
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(api.calls).toEqual([
      { body: { description: "Reminds everyone." }, name: "POST profile-draft" },
    ]);
    expect(field(DESCRIPTION).value).toBe(DRAFT.description);
    expect(field("company-key-features").value).toBe("Automatic reminders");
    expect(field(NAME).value).toBe("Acme Next");
    expect(pageText()).toContain("Nothing is saved yet");
    expect(isUnsaved()).toBe(true);

    await press("Undo");

    expect(field(DESCRIPTION).value).toBe("Reminds everyone.");
    expect(field("company-key-features").value).toBe("Reminders");
    expect(field(NAME).value).toBe("Acme Next");
  });

  it("asks for no draft while a save is on its way", async () => {
    let answer: (product: unknown) => void = () => undefined;
    const api = openSettings({
      "PATCH product": () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
      "POST profile-draft": async () => ({ draft: DRAFT, status: "written" }),
    });
    typeInto(field(NAME), "Acme Next");

    await press("Save");
    expect(buttonNamed(WRITE).getAttribute("aria-disabled")).toBe("true");
    await press(WRITE);
    await act(async () => {
      answer({ ...PRODUCT, name: "Acme Next" });
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(api.names()).toEqual(["PATCH product"]);
    expect(toast.success).toHaveBeenCalledWith("Saved");

    await press(WRITE);

    expect(field(DESCRIPTION).value).toBe(DRAFT.description);
  });

  it("offers a draft first while nothing is described, and saves it without the rest", async () => {
    const product = { ...PRODUCT, description: null, industry: null, keyFeatures: [] };
    const api = openSettings(
      {
        "PATCH product": saved,
        "POST profile-draft": async () => ({ draft: DRAFT, status: "written" }),
      },
      product,
    );

    await press(WRITE);
    await press("Save");

    expect(api.calls).toEqual([
      { body: { description: null }, name: "POST profile-draft" },
      { body: DRAFT, name: "PATCH product" },
    ]);
    expect(pageText()).not.toContain("Nothing is saved yet");
  });

  it.each([
    [
      "the day's limit",
      async () => ({ reason: "limit_reached", status: "refused" }),
      "today's limit",
    ],
    [
      "a silent website",
      async () => ({ reason: "not_understood", status: "refused" }),
      "doesn't say",
    ],
    ["a broken request", async () => undefined, "nothing was changed"],
  ])("explains %s, and leaves the fields alone", async (_reason, answer, text) => {
    openSettings({ "POST profile-draft": answer });

    await press(WRITE);

    expect(pageText()).toContain(text);
    expect(field(DESCRIPTION).value).toBe(PRODUCT.description);
    expect(field(DESCRIPTION).matches(":disabled")).toBe(false);
    expect(isUnsaved()).toBe(false);
  });
});

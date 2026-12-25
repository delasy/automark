// @vitest-environment happy-dom
import type { OwnAccountName, ProductDto } from "@huglead/shared/dtos";
import { UpdateProductBodySchema } from "@huglead/shared/validators";
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SocialAccountsForm } from "../../src/components/organizations/accounts/SocialAccountsForm";
import { buttonNamed, mount, typeInto, unmountAll } from "../support/dom";
import { createProductApi, ORGANIZATION_ID, useStoredProduct } from "../support/product-api";
import { productFixture } from "../support/product-fixture";

vi.mock("../../src/env/client", () => ({
  clientEnv: { NEXT_PUBLIC_API_URL: "https://api.huglead.test" },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const PAGE = "https://linkedin.com/company/acme";
const FOUND = {
  companyLinkedinUrl: PAGE,
  companyXHandle: "acme",
  personalLinkedinUrl: null,
  personalXHandle: null,
};

const NAMES: readonly OwnAccountName[] = [
  "companyLinkedinUrl",
  "companyXHandle",
  "personalLinkedinUrl",
  "personalXHandle",
];

type OwnAccounts = ProductDto["ownAccounts"];

function Settings() {
  const product = useStoredProduct();

  return product === null
    ? null
    : createElement(SocialAccountsForm, {
        canManage: true,
        isLapsed: false,
        organizationId: ORGANIZATION_ID,
        product,
      });
}

function openSettings(ownAccounts: OwnAccounts) {
  const product = productFixture({ ownAccounts, status: "ready" });
  const api = createProductApi(product, {
    "PATCH product": async (body) => {
      const { ownAccounts: saved = {} } = UpdateProductBodySchema.parse(body);
      const isConfirmed = (name: OwnAccountName) =>
        saved[name] === undefined ? ownAccounts.confirmed.includes(name) : saved[name] !== null;

      return {
        ...product,
        ownAccounts: {
          ...ownAccounts,
          ...saved,
          confirmed: NAMES.filter(isConfirmed),
        },
      };
    },
  });
  mount(createElement(api.Provider, null, createElement(Settings)));

  return api;
}

function field(name: string): HTMLInputElement {
  const found = document.getElementById(`company-${name}`);

  if (!(found instanceof HTMLInputElement)) {
    throw new Error(`No field "${name}"`);
  }

  return found;
}

async function press(name: string): Promise<void> {
  await act(async () => {
    buttonNamed(name).click();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

function pageText(): string {
  return document.body.textContent;
}

afterEach(unmountAll);

describe("SocialAccountsForm", () => {
  it("offers what the website links to, and confirms it only with a save", async () => {
    const api = openSettings({ ...FOUND, confirmed: [] });
    expect(field("companyLinkedinUrl").value).toBe("");
    expect(pageText()).toContain("linkedin.com/company/acme and @acme");
    expect(buttonNamed("Save").disabled).toBe(true);

    await press("Fill in");

    expect(field("companyLinkedinUrl").value).toBe("linkedin.com/company/acme");
    expect(pageText()).not.toContain("Not confirmed yet");
    expect(api.calls).toEqual([]);

    await press("Save");

    expect(api.calls).toEqual([
      {
        body: { ownAccounts: { companyLinkedinUrl: PAGE, companyXHandle: "acme" } },
        name: "PATCH product",
      },
    ]);
    expect(buttonNamed("Save").disabled).toBe(true);
    expect(pageText()).not.toContain("Not confirmed yet");
  });

  it("removes one account and keeps the others", async () => {
    const api = openSettings({ ...FOUND, confirmed: ["companyLinkedinUrl", "companyXHandle"] });
    typeInto(field("companyXHandle"), " ");

    await press("Save");

    expect(api.calls).toEqual([
      { body: { ownAccounts: { companyXHandle: null } }, name: "PATCH product" },
    ]);
  });

  it("saves what was typed, and leaves the found accounts as they are", async () => {
    const api = openSettings({ ...FOUND, confirmed: [] });
    typeInto(field("companyXHandle"), "acmehq");
    expect(pageText()).toContain("Not confirmed yet: linkedin.com/company/acme.");

    await press("Save");

    expect(api.calls).toEqual([
      { body: { ownAccounts: { companyXHandle: "acmehq" } }, name: "PATCH product" },
    ]);
    expect(pageText()).toContain("Not confirmed yet: linkedin.com/company/acme.");
  });

  it("points at an address of the wrong kind and saves nothing", async () => {
    const api = openSettings({ ...FOUND, confirmed: [] });
    typeInto(field("personalLinkedinUrl"), PAGE);

    await press("Save");

    expect(pageText()).toContain("Use a profile");
    expect(api.calls).toEqual([]);
  });
});

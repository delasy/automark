// @vitest-environment happy-dom
import { act, createElement, Fragment } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OrganizationNameSlugForm } from "../../src/components/organizations/OrganizationNameSlugForm";
import { OrganizationWebsiteForm } from "../../src/components/organizations/OrganizationWebsiteForm";
import { mount, typeInto, unmountAll } from "../support/dom";
import { createProductApi, ORGANIZATION_ID } from "../support/product-api";
import { productFixture } from "../support/product-fixture";

vi.mock("../../src/env/client", () => ({
  clientEnv: { NEXT_PUBLIC_API_URL: "https://api.huglead.test" },
}));

const replace = vi.hoisted(() => vi.fn<(href: string) => void>());

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

const SAVE_ORGANIZATION = `PATCH ${ORGANIZATION_ID}`;
const WEBSITE = "https://acme.example";
const WEBSITE_FIRST = "Save your website below";

function openOrganizationSettings(saved: Promise<void> = Promise.resolve()) {
  const api = createProductApi(productFixture({ website: WEBSITE }), {
    "GET slug-available": async () => ({ available: true }),
    [SAVE_ORGANIZATION]: async (body) => {
      await saved;
      return { id: ORGANIZATION_ID, slug: "acme", ...Object(body) };
    },
  });
  const forms = createElement(
    Fragment,
    null,
    createElement(OrganizationNameSlugForm, {
      initialName: "Acme",
      initialSlug: "acme",
      organizationId: ORGANIZATION_ID,
    }),
    createElement(OrganizationWebsiteForm, { organizationId: ORGANIZATION_ID, website: WEBSITE }),
  );
  mount(createElement(api.Provider, null, forms));

  return api;
}

function found<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);

  if (element === null) {
    throw new Error(`Nothing matches ${selector}`);
  }

  return element;
}

function type(selector: string, text: string): void {
  typeInto(found<HTMLInputElement>(selector), text);
}

function pageText(): string {
  return document.body.textContent;
}

function pause(): Promise<void> {
  return act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

async function untilSlugIsChecked(): Promise<void> {
  await pause();

  if (!pageText().includes("is available")) {
    await untilSlugIsChecked();
  }
}

async function pressSave(): Promise<void> {
  act(() => found<HTMLButtonElement>("form button[type=submit]").click());
  await pause();
}

afterEach(() => {
  unmountAll();
  replace.mockReset();
});

describe("OrganizationNameSlugForm", () => {
  it("keeps the old slug while the website is unsaved, and says why, until the website is settled", async () => {
    const api = openOrganizationSettings();
    type("#organization-website", "other.example");
    type("input[name=slug]", "acme-next");
    await untilSlugIsChecked();

    expect(pageText()).toContain(WEBSITE_FIRST);
    await pressSave();
    expect(api.names()).not.toContain(SAVE_ORGANIZATION);
    expect(replace).not.toHaveBeenCalled();

    type("#organization-website", WEBSITE);
    expect(pageText()).not.toContain(WEBSITE_FIRST);
    await pressSave();
    expect(api.names()).toContain(SAVE_ORGANIZATION);
    expect(replace).toHaveBeenCalledExactlyOnceWith("/acme-next/settings");
  });

  it("saves a new name while the website is unsaved, because the page stays", async () => {
    const api = openOrganizationSettings();
    type("#organization-website", "other.example");
    type("input[name=name]", "Acme Next");
    await pause();

    expect(pageText()).not.toContain(WEBSITE_FIRST);
    await pressSave();
    expect(api.names()).toContain(SAVE_ORGANIZATION);
    expect(replace).not.toHaveBeenCalled();
    expect(found<HTMLInputElement>("#organization-website").value).toBe("other.example");
  });

  it("takes no website while the slug is being saved, which would lose it", async () => {
    const { promise: saved, resolve: save } = Promise.withResolvers<void>();
    openOrganizationSettings(saved);
    const website = () => found<HTMLInputElement>("#organization-website");
    expect(website().readOnly).toBe(false);
    type("input[name=slug]", "acme-next");
    await untilSlugIsChecked();

    await pressSave();
    expect(replace).not.toHaveBeenCalled();
    expect(website().readOnly).toBe(true);

    save();
    await pause();
    expect(website().readOnly).toBe(false);
  });
});

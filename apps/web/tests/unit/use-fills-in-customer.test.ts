// @vitest-environment happy-dom
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useFillsInCustomer } from "../../src/hooks/useFillsInCustomer";
import { mount, unmountAll } from "../support/dom";
import { createProductApi, useStoredProduct } from "../support/product-api";
import { productFixture } from "../support/product-fixture";

vi.mock("../../src/env/client", () => ({
  clientEnv: { NEXT_PUBLIC_API_URL: "https://api.huglead.test" },
}));

const PRODUCT = productFixture({
  campaignGoal: "meetings",
  description: "We draw logos",
  industry: "Design",
  keyFeatures: ["Logos in a week"],
  name: "Fern Studio",
  status: "ready",
  tone: "direct",
});

let choice: ReturnType<typeof useFillsInCustomer>;

function Probe() {
  choice = useFillsInCustomer(useStoredProduct());
  return null;
}

function openWithoutHelp() {
  const api = createProductApi(PRODUCT, {});
  mount(createElement(api.Provider, null, createElement(Probe)));
  expect(choice.fillsInCustomer).toBe(false);
  act(() => choice.fillIn());

  return api;
}

afterEach(unmountAll);

describe("useFillsInCustomer", () => {
  it("remembers the choice through a changed description and a job stopped late", async () => {
    const api = openWithoutHelp();

    await api.store({ ...PRODUCT, description: "We draw logos and menus" });
    expect(choice.fillsInCustomer).toBe(true);
    await api.store({ ...PRODUCT, status: "building" });
    expect(choice.fillsInCustomer).toBe(true);
  });

  it("offers the help again once another website is being read", async () => {
    const api = openWithoutHelp();

    await api.store({ ...PRODUCT, description: null, industry: null, status: "building" });
    await api.store(PRODUCT);

    expect(choice.fillsInCustomer).toBe(false);
  });
});

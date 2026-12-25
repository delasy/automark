// @vitest-environment happy-dom
import { UpdateProductBodySchema } from "@huglead/shared/validators";
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useTargetingDraft, type TargetingForm } from "../../src/hooks/useTargetingDraft";
import { mount, unmountAll } from "../support/dom";
import { createProductApi, ORGANIZATION_ID, useStoredProduct } from "../support/product-api";
import { productFixture } from "../support/product-fixture";

vi.mock("../../src/env/client", () => ({
  clientEnv: { NEXT_PUBLIC_API_URL: "https://api.huglead.test" },
}));

const PRODUCT = productFixture({ status: "ready", targetTitles: ["Owner"] });

let form: TargetingForm;

function Form() {
  form = useTargetingDraft({ organizationId: ORGANIZATION_ID, product: useStoredProduct() });
  return null;
}

function openForm(savesProduct: (body: unknown) => Promise<unknown>) {
  const api = createProductApi(PRODUCT, { "PATCH product": savesProduct });
  mount(createElement(api.Provider, null, createElement(Form)));

  return api;
}

function saved(body: unknown): Promise<unknown> {
  return Promise.resolve({ ...PRODUCT, ...UpdateProductBodySchema.parse(body) });
}

afterEach(unmountAll);

describe("useTargetingDraft", () => {
  it("sends nothing when nothing changed", async () => {
    const api = openForm(saved);

    await act(() => form.save(["targetTitles", "exclusions"]));

    expect(api.calls).toEqual([]);
  });

  it("sends the changes of one step, and keeps those of the others", async () => {
    const api = openForm(saved);

    act(() => form.change({ targetIndustries: ["Design"] }));
    act(() => form.setTyped("targetTitles", "Chef"));
    await act(() => form.save(["targetTitles"]));

    expect(api.calls).toEqual([
      { body: { targetTitles: ["Owner", "Chef"] }, name: "PATCH product" },
    ]);
    expect(form.values).toMatchObject({
      targetIndustries: ["Design"],
      targetTitles: ["Owner", "Chef"],
    });
    expect(form.typed.targetTitles).toBeUndefined();
  });

  it("keeps everything after a failed save, and sends it with the next one", async () => {
    const answers = [Promise.resolve(undefined), saved({ targetTitles: ["Baker", "Chef"] })];
    const api = openForm(() => answers.shift() ?? Promise.resolve(undefined));

    act(() => form.change({ targetTitles: ["Baker"] }));
    act(() => form.setTyped("targetTitles", "Chef"));
    await act(() => expect(form.save(["targetTitles"])).rejects.toThrow());

    expect(form.values.targetTitles).toEqual(["Baker"]);
    expect(form.typed.targetTitles).toBe("Chef");

    await act(() => form.save(["targetTitles"]));

    expect(api.calls.map(({ body }) => body)).toEqual([
      { targetTitles: ["Baker", "Chef"] },
      { targetTitles: ["Baker", "Chef"] },
    ]);
    expect(form.values.targetTitles).toEqual(["Baker", "Chef"]);
  });

  it("drops the draft once another website is being read", async () => {
    const api = openForm(saved);
    act(() => form.change({ targetTitles: ["Baker"] }));
    act(() => form.setTyped("exclusions", "Students"));

    await api.store({ ...PRODUCT, status: "building", targetTitles: [] });
    await api.store({ ...PRODUCT, targetTitles: ["Lawyer"] });

    expect(form.values.targetTitles).toEqual(["Lawyer"]);
    expect(form.typed.exclusions).toBeUndefined();
  });
});

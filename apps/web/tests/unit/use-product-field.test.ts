// @vitest-environment happy-dom
import type { ProductDto } from "@huglead/shared/dtos";
import { UpdateProductBodySchema } from "@huglead/shared/validators";
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Autosave } from "../../src/hooks/useAutosave";
import { useProductField } from "../../src/hooks/useProductField";
import { useUpdateProduct } from "../../src/hooks/useUpdateProduct";
import { autosaveWait } from "../../src/lib/autosave";
import { mount, unmountAll } from "../support/dom";
import { createProductApi, ORGANIZATION_ID, useStoredProduct } from "../support/product-api";
import { productFixture } from "../support/product-fixture";

vi.mock("../../src/env/client", () => ({
  clientEnv: { NEXT_PUBLIC_API_URL: "https://api.huglead.test" },
}));

const ANSWER_MS = 700;
const PRODUCT = productFixture({ name: "Acme", painPoints: ["Slow"], status: "ready" });
const PAGE = { href: "/acme/settings/goals", name: "Goals" };

let name: Autosave<string>;
let painPoints: Autosave<string[]>;
let saveByHand: (industry: string) => Promise<ProductDto>;

interface FieldsProps {
  product: ProductDto;
}

function Fields({ product }: Readonly<FieldsProps>) {
  const shared = {
    failedText: "Couldn't save it.",
    organizationId: ORGANIZATION_ID,
    page: PAGE,
    product,
    waitMs: autosaveWait.choice,
  };
  const { mutateAsync } = useUpdateProduct();
  name = useProductField<string>({
    ...shared,
    read: (stored) => stored.name,
    toChanges: (value) => ({ name: value }),
  });
  painPoints = useProductField<string[]>({
    ...shared,
    read: (stored) => [...stored.painPoints],
    toChanges: (value) => ({ painPoints: value }),
  });
  saveByHand = (industry) =>
    mutateAsync({ changes: { industry }, organizationId: ORGANIZATION_ID });

  return null;
}

function Page() {
  const product = useStoredProduct();
  return product === null ? null : createElement(Fields, { product });
}

function openPage() {
  let stored: object = PRODUCT;
  let running = 0;
  const mostAtOnce = { count: 0 };
  const api = createProductApi(PRODUCT, {
    "PATCH product": async (body) => {
      running += 1;
      mostAtOnce.count = Math.max(mostAtOnce.count, running);
      await new Promise((resolve) => setTimeout(resolve, ANSWER_MS));
      running -= 1;
      stored = { ...stored, ...UpdateProductBodySchema.parse(body) };
      return stored;
    },
  });
  mount(createElement(api.Provider, null, createElement(Page)));

  return { bodies: () => api.calls.map(({ body }) => body), mostAtOnce, stored: () => stored };
}

function wait(ms: number): Promise<void> {
  return act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  unmountAll();
  vi.useRealTimers();
});

describe("useProductField", () => {
  it("saves two fields edited in quick succession one after another, and no answer reverts the other field", async () => {
    const page = openPage();

    act(() => name.change("Acme Inc"));
    await wait(200);
    act(() => painPoints.change(["Slow", "Costly"]));
    await wait(autosaveWait.choice);
    expect(page.bodies()).toEqual([{ name: "Acme Inc" }]);
    expect([name.status, painPoints.status]).toEqual(["saving", "saving"]);

    await wait(ANSWER_MS);
    expect(name).toMatchObject({ status: "saved", value: "Acme Inc" });
    expect(painPoints).toMatchObject({ status: "saving", value: ["Slow", "Costly"] });

    act(() => name.change("Acme Ltd"));
    await wait(ANSWER_MS);
    expect(name.value).toBe("Acme Ltd");
    expect(painPoints).toMatchObject({ status: "saved", value: ["Slow", "Costly"] });
    await wait(autosaveWait.choice + ANSWER_MS);

    expect(page.bodies()).toEqual([
      { name: "Acme Inc" },
      { painPoints: ["Slow", "Costly"] },
      { name: "Acme Ltd" },
    ]);
    expect(page.mostAtOnce.count).toBe(1);
    expect(page.stored()).toMatchObject({ name: "Acme Ltd", painPoints: ["Slow", "Costly"] });
  });

  it("waits for a save made with a button", async () => {
    const page = openPage();

    await act(async () => {
      void saveByHand("Design");
      name.change("Acme Inc");
      name.flush();
      await vi.advanceTimersByTimeAsync(ANSWER_MS / 2);
    });
    expect(page.bodies()).toEqual([{ industry: "Design" }]);
    await wait(2 * ANSWER_MS);

    expect(page.mostAtOnce.count).toBe(1);
    expect(page.stored()).toMatchObject({ industry: "Design", name: "Acme Inc" });
  });

  it("finishes a save after its page is gone", async () => {
    const page = openPage();
    act(() => painPoints.change([]));

    act(unmountAll);
    await wait(ANSWER_MS);

    expect(page.bodies()).toEqual([{ painPoints: [] }]);
    expect(page.stored()).toMatchObject({ painPoints: [] });
  });
});

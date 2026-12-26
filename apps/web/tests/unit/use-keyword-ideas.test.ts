// @vitest-environment happy-dom
import type { ProductDto } from "@huglead/shared/dtos";
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useKeywordIdeas, type KeywordIdeas } from "../../src/hooks/useKeywordIdeas";
import { mount, unmountAll } from "../support/dom";
import { createProductApi, ORGANIZATION_ID, useStoredProduct } from "../support/product-api";
import { productFixture } from "../support/product-fixture";

vi.mock("../../src/env/client", () => ({
  clientEnv: { NEXT_PUBLIC_API_URL: "https://api.huglead.test" },
}));

const ASK = "POST keyword-suggestions";
const PRODUCT = productFixture({ keywords: ["cafe logo"], keywordSuggestions: ["shop sign"] });

let ideas: KeywordIdeas;
let product: ProductDto | null;

function Ideas() {
  ideas = useKeywordIdeas(ORGANIZATION_ID);
  product = useStoredProduct();
  return null;
}

function openIdeas() {
  let answerAsk: (value: unknown) => void = () => undefined;
  const api = createProductApi(PRODUCT, {
    [ASK]: () => new Promise((resolve) => (answerAsk = resolve)),
  });
  mount(createElement(api.Provider, null, createElement(Ideas)));

  return {
    ...api,
    answer: (value: unknown) => {
      answerAsk(value);
      return settle();
    },
  };
}

function settle(): Promise<void> {
  return act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

async function ask(): Promise<void> {
  act(() => ideas.ask());
  await settle();
}

afterEach(unmountAll);

describe("useKeywordIdeas", () => {
  it("asks once however often it is pressed, and says nothing until there is an answer", async () => {
    const api = openIdeas();
    expect(ideas).toMatchObject({ isAsking: false, outcome: null });

    await ask();
    await ask();

    expect(api.names()).toEqual([ASK]);
    expect(ideas).toMatchObject({ isAsking: true, outcome: null });
  });

  it("takes over the new suggestions and leaves the rest of the product alone", async () => {
    const api = openIdeas();
    await ask();
    await api.store({ ...PRODUCT, keywords: ["cafe logo", "saved meanwhile"] });
    await api.answer({
      added: 1,
      product: { ...PRODUCT, keywordSuggestions: ["shop sign", "menu design"] },
      status: "found",
    });

    expect(ideas).toMatchObject({ isAsking: false, outcome: "added" });
    expect(product).toEqual({
      ...PRODUCT,
      keywords: ["cafe logo", "saved meanwhile"],
      keywordSuggestions: ["shop sign", "menu design"],
    });
  });

  it("keeps a newer, longer list when an older answer arrives after it", async () => {
    const api = openIdeas();
    const newer = { ...PRODUCT, keywordSuggestions: ["shop sign", "menu design", "window art"] };
    await ask();
    await api.store(newer);
    await api.answer({
      added: 1,
      product: { ...PRODUCT, keywordSuggestions: ["shop sign", "menu design"] },
      status: "found",
    });

    expect(product).toEqual(newer);
  });

  it.each([
    [{ added: 0, product: PRODUCT, status: "found" }, "none"],
    [{ reason: "limit_reached", status: "refused" }, "limit_reached"],
    [{ reason: "not_ready", status: "refused" }, "failed"],
    [undefined, "failed"],
  ])("says so when nothing came of it: %j", async (answer, outcome) => {
    const api = openIdeas();
    await ask();
    await api.answer(answer);

    expect(ideas).toMatchObject({ isAsking: false, outcome });
    expect(product).toEqual(PRODUCT);
  });

  it("can be asked again after a failure", async () => {
    const api = openIdeas();
    await ask();
    await api.answer(undefined);
    await ask();

    expect(ideas).toMatchObject({ isAsking: true, outcome: null });
    expect(api.names()).toEqual([ASK, ASK]);
  });
});

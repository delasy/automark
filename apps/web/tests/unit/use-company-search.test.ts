// @vitest-environment happy-dom
import type { CompanySearchDto } from "@huglead/shared/dtos";
import { onlineManager } from "@tanstack/react-query";
import { act, createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCompanySearch } from "../../src/hooks/useCompanySearch";
import type { CompanySearchState } from "../../src/lib/company-search";
import { mount, unmountAll } from "../support/dom";
import { createProductApi, ORGANIZATION_ID } from "../support/product-api";
import { productFixture } from "../support/product-fixture";

vi.mock("../../src/env/client", () => ({
  clientEnv: { NEXT_PUBLIC_API_URL: "https://api.huglead.test" },
}));

const DEBOUNCE_MS = 400;

interface OpenAnswer {
  answer: (value: unknown) => void;
  query: string | null;
}

let asked: OpenAnswer[];
let search: CompanySearchState;
let close: () => void;
let type: (text: string) => void;

function Search() {
  const [text, setText] = useState("");
  const [isActive, setIsActive] = useState(true);
  close = () => act(() => setIsActive(false));
  type = (typed) => act(() => setText(typed));
  search = useCompanySearch({ isActive, organizationId: ORGANIZATION_ID, text });
  return null;
}

function found(name: string): CompanySearchDto {
  const company = { description: null, linkedinUrl: `https://linkedin.com/company/${name}`, name };
  return { companies: [company], status: "found" };
}

function pass(milliseconds: number): Promise<unknown> {
  return act(() => vi.advanceTimersByTimeAsync(milliseconds));
}

async function answer(index: number, value: unknown): Promise<void> {
  asked[index]?.answer(value);
  await pass(1);
}

function queries(): (string | null)[] {
  return asked.map(({ query }) => query);
}

beforeEach(() => {
  vi.useFakeTimers();
  asked = [];
  const api = createProductApi(productFixture(), {
    "GET companies": (_body, params) =>
      new Promise((resolve) => {
        asked.push({ answer: resolve, query: params.get("query") });
      }),
  });
  mount(createElement(api.Provider, null, createElement(Search)));
});

afterEach(() => {
  unmountAll();
  onlineManager.setOnline(true);
  vi.useRealTimers();
});

describe("useCompanySearch", () => {
  it("waits until the typing stops, and then asks once", async () => {
    type("glo");
    await pass(DEBOUNCE_MS - 1);
    type("glob");
    await pass(DEBOUNCE_MS - 1);

    expect(search).toEqual({ status: "searching" });
    expect(queries()).toEqual([]);

    await pass(1);
    expect(queries()).toEqual(["glob"]);
    expect(search).toEqual({ status: "searching" });

    await answer(0, found("globex"));
    expect(search).toEqual(found("globex"));
  });

  it.each(["gl", "globex.example", "linkedin.com/company/globex"])(
    "has nothing to ask for %s",
    async (text) => {
      type(text);
      await pass(DEBOUNCE_MS);

      expect(search).toEqual({ status: "idle" });
      expect(queries()).toEqual([]);
    },
  );

  it("does not ask when the list closes before the typing settles", async () => {
    type("globex");
    close();
    await pass(DEBOUNCE_MS);

    expect(search).toEqual({ status: "idle" });
    expect(queries()).toEqual([]);
  });

  it("never shows the answer to an older text", async () => {
    type("globex");
    await pass(DEBOUNCE_MS);
    type("initech");
    await answer(0, found("globex"));
    expect(search).toEqual({ status: "searching" });

    await pass(DEBOUNCE_MS);
    await answer(1, found("initech"));
    expect(search).toEqual(found("initech"));
  });

  it("keeps a newer answer when the older one comes last", async () => {
    type("globex");
    await pass(DEBOUNCE_MS);
    type("initech");
    await pass(DEBOUNCE_MS);
    await answer(1, found("initech"));
    await answer(0, found("globex"));

    expect(search).toEqual(found("initech"));
  });

  it("asks only once for the same text, also while its answer is on the way", async () => {
    type("globex");
    await pass(DEBOUNCE_MS);
    type("initech");
    await pass(DEBOUNCE_MS);
    type(" Globex ");
    await pass(DEBOUNCE_MS);
    await answer(0, found("globex"));

    expect(search).toEqual(found("globex"));
    expect(queries()).toEqual(["globex", "initech"]);
  });

  it("says when the request fails, and does not repeat it", async () => {
    type("globex");
    await pass(DEBOUNCE_MS);
    await answer(0, undefined);
    expect(search).toEqual({ reason: "failed", status: "stopped" });

    type("globe");
    await pass(DEBOUNCE_MS);
    type("globex");
    await pass(DEBOUNCE_MS);

    expect(search).toEqual({ reason: "failed", status: "stopped" });
    expect(queries()).toEqual(["globex", "globe"]);
  });

  it("passes on why the search was refused", async () => {
    type("globex");
    await pass(DEBOUNCE_MS);
    await answer(0, { reason: "limit_reached", status: "refused" });

    expect(search).toEqual({ reason: "limit_reached", status: "stopped" });
  });

  it("says when the browser is offline, and searches once it is back", async () => {
    onlineManager.setOnline(false);
    type("globex");
    await pass(DEBOUNCE_MS);
    expect(search).toEqual({ reason: "offline", status: "stopped" });
    expect(queries()).toEqual([]);

    act(() => onlineManager.setOnline(true));
    await pass(1);
    await answer(0, found("globex"));
    expect(search).toEqual(found("globex"));
  });
});

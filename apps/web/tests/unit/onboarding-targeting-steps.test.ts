// @vitest-environment happy-dom
import type { ProductDto } from "@huglead/shared/dtos";
import { UpdateProductBodySchema } from "@huglead/shared/validators";
import { act, createElement, type ComponentType } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OnboardingCompetitorsStep } from "../../src/components/organizations/OnboardingCompetitorsStep";
import { OnboardingKeywordsStep } from "../../src/components/organizations/OnboardingKeywordsStep";
import { OnboardingReviewStep } from "../../src/components/organizations/OnboardingReviewStep";
import { OnboardingSignalsStep } from "../../src/components/organizations/OnboardingSignalsStep";
import type { OnboardingTargetingStepProps } from "../../src/components/organizations/OnboardingTargetingStep";
import { useKeywordIdeas } from "../../src/hooks/useKeywordIdeas";
import { useTargetingDraft } from "../../src/hooks/useTargetingDraft";
import {
  buttonNamed,
  click,
  endPointer,
  inputNamed,
  mount,
  press,
  pressPointer,
  typeInto,
  unmountAll,
} from "../support/dom";
import { createProductApi, ORGANIZATION_ID, useStoredProduct } from "../support/product-api";
import { productFixture } from "../support/product-fixture";

vi.mock("../../src/env/client", () => ({
  clientEnv: { NEXT_PUBLIC_API_URL: "https://api.huglead.test" },
}));

const ASK = "POST keyword-suggestions";
const SAVE = "PATCH product";
const SEARCH = "GET companies";
const SEARCH_LABEL = "Company name, website or LinkedIn page";
const GLOBEX = {
  domain: "globex.example",
  linkedinUrl: null,
  name: "Globex",
  xHandle: null,
};
const WRITTEN = productFixture({
  idealCustomer: "Owners of small cafes",
  keywordSuggestions: ["shop sign", "menu design"],
  keywords: ["cafe logo"],
  offer: "Logos in a week",
  status: "ready",
  trackedEvents: ["funding"],
});

type Step = ComponentType<OnboardingTargetingStepProps>;

const onSaved = vi.fn<() => void>();

function ReviewStep(props: Readonly<OnboardingTargetingStepProps>) {
  return createElement(OnboardingReviewStep, { ...props, isStarting: false });
}

interface ScreenProps {
  step: Step;
}

function Screen({ step }: Readonly<ScreenProps>) {
  const product = useStoredProduct();

  return createElement(step, {
    ideas: useKeywordIdeas(ORGANIZATION_ID),
    onBack: vi.fn<() => void>(),
    onSaved,
    organizationId: ORGANIZATION_ID,
    product,
    progress: null,
    targeting: useTargetingDraft({ organizationId: ORGANIZATION_ID, product }),
  });
}

function openStep(
  step: Step,
  product: ProductDto,
  answers: Parameters<typeof createProductApi>[1] = {},
) {
  let stored = product;
  const api = createProductApi(product, {
    [SAVE]: (body) => {
      const { ownAccounts: _ownAccounts, ...changes } = UpdateProductBodySchema.parse(body);
      stored = { ...stored, ...changes };
      return Promise.resolve(stored);
    },
    ...answers,
  });
  mount(createElement(api.Provider, null, createElement(Screen, { step })));

  return {
    ...api,
    asks: (name: string) => api.names().filter((called) => called === name).length,
    saves: () => api.calls.filter(({ name }) => name === SAVE).map(({ body }) => body),
  };
}

function settle(milliseconds = 10): Promise<void> {
  return act(async () => {
    await new Promise((resolve) => setTimeout(resolve, milliseconds));
  });
}

async function submit(name = "Continue"): Promise<void> {
  click(buttonNamed(name));
  await settle();
}

async function searchSettles(): Promise<void> {
  await settle(450);
  await settle();
}

function byRole(role: string): string[] {
  return [...document.querySelectorAll(`[role="${role}"]`)].map(({ textContent }) => textContent);
}

function chosen(): string[] {
  return [...document.querySelectorAll("button[aria-label^='Remove ']")].map(
    (button) => button.getAttribute("aria-label")?.replace("Remove ", "") ?? "",
  );
}

function suggested(): string[] {
  return [...document.querySelectorAll("[data-suggestion]")].map(({ textContent }) => textContent);
}

function addCompetitor(text: string): void {
  typeInto(inputNamed(SEARCH_LABEL), text);
  press("Enter");
}

afterEach(() => {
  unmountAll();
  onSaved.mockReset();
});

describe("the signals step", () => {
  const checked = () =>
    [...document.querySelectorAll('[role="switch"][aria-checked="true"]')].map(
      (event) =>
        document.getElementById(event.getAttribute("aria-labelledby") ?? "")?.textContent ?? "",
    );

  it("saves the defaults it was given, also when nothing was touched", async () => {
    const api = openStep(OnboardingSignalsStep, WRITTEN);
    expect(checked()).toEqual(["Funding"]);
    expect(document.body.textContent).toContain("These start with your plan.");

    await submit();

    expect(api.saves()).toEqual([{ trackedEvents: ["funding"] }]);
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it("saves an empty choice", async () => {
    const api = openStep(OnboardingSignalsStep, WRITTEN);
    act(() => document.querySelector<HTMLElement>('[role="switch"]')?.click());
    expect(checked()).toEqual([]);

    await submit();

    expect(api.saves()).toEqual([{ trackedEvents: [] }]);
  });
});

describe("the keywords step", () => {
  it("adds a suggestion, and offers it again once it is removed", async () => {
    const api = openStep(OnboardingKeywordsStep, WRITTEN);

    click(buttonNamed("Add shop sign"));
    expect(chosen()).toEqual(["cafe logo", "shop sign"]);
    expect(suggested()).toEqual(["menu design"]);
    expect(document.activeElement).toBe(buttonNamed("Add menu design"));

    click(buttonNamed("Add menu design"));
    expect(suggested()).toEqual([]);
    expect(document.activeElement).not.toBe(document.body);

    click(buttonNamed("Remove shop sign"));
    expect(suggested()).toEqual(["shop sign"]);

    await submit();
    expect(api.saves()).toEqual([{ keywords: ["cafe logo", "menu design"] }]);
  });

  it("stays usable while it looks for more, and keeps what was typed and added", async () => {
    let answerAsk: (value: unknown) => void = () => undefined;
    openStep(OnboardingKeywordsStep, WRITTEN, {
      [ASK]: () => new Promise((resolve) => (answerAsk = resolve)),
    });

    click(buttonNamed("Suggest more"));
    await settle();
    expect(buttonNamed("Suggesting\u2026").getAttribute("aria-busy")).toBe("true");
    click(buttonNamed("Add shop sign"));
    typeInto(inputNamed("Add keyword"), "half typed");

    answerAsk({
      added: 1,
      product: { ...WRITTEN, keywordSuggestions: ["shop sign", "menu design", "door sign"] },
      status: "found",
    });
    await settle();

    expect(chosen()).toEqual(["cafe logo", "shop sign"]);
    expect(suggested()).toEqual(["menu design", "door sign"]);
    expect(inputNamed("Add keyword").value).toBe("half typed");
    expect(byRole("status")).toContain("More suggestions added.");
    expect(buttonNamed("Suggest more")).toBeDefined();
  });

  it.each([
    ["nothing new", { added: 0, product: WRITTEN, status: "found" }, "We found no new keywords."],
    ["the limit", { reason: "limit_reached", status: "refused" }, "You've reached the limit."],
    ["a failure", undefined, "That didn't work. Try again, or add your own."],
  ])("explains %s, and still takes a keyword typed by hand", async (_case, answer, text) => {
    openStep(OnboardingKeywordsStep, WRITTEN, { [ASK]: () => Promise.resolve(answer) });

    click(buttonNamed("Suggest more"));
    await settle();
    expect(byRole("status").some((status) => status.startsWith(text))).toBe(true);

    typeInto(inputNamed("Add keyword"), "door sign");
    press("Enter");
    expect(chosen()).toEqual(["cafe logo", "door sign"]);
  });

  it("does not offer more to someone who fills it in alone", () => {
    openStep(OnboardingKeywordsStep, productFixture({ status: "ready" }));

    expect(() => buttonNamed("Suggest more")).toThrow();
    expect(() => buttonNamed("Continue without keywords")).toThrow();
    expect(document.body.textContent).toContain("Without keywords, we choose what to search for.");
  });

  it("goes on without keywords", async () => {
    const api = openStep(OnboardingKeywordsStep, WRITTEN);
    typeInto(inputNamed("Add keyword"), "door sign");

    await submit("Continue without keywords");

    expect(api.saves()).toEqual([{ keywords: [] }]);
    expect(onSaved).toHaveBeenCalledOnce();
    expect(chosen()).toEqual([]);
    expect(inputNamed("Add keyword").value).toBe("");
  });
});

describe("a full list of keywords", () => {
  const NINE = Array.from({ length: 9 }, (_item, index) => `keyword ${String(index)}`);

  it("shows no suggestions and asks for none, until a keyword is removed", () => {
    openStep(OnboardingKeywordsStep, { ...WRITTEN, keywords: NINE });

    click(buttonNamed("Add shop sign"));
    expect(chosen()).toEqual([...NINE, "shop sign"]);
    expect(suggested()).toEqual([]);
    expect(() => buttonNamed("Suggest more")).toThrow();
    expect(document.activeElement).not.toBe(document.body);

    click(buttonNamed("Remove keyword 0"));
    expect(suggested()).toEqual(["menu design"]);
    expect(buttonNamed("Suggest more")).toBeDefined();
  });

  it("keeps a typed keyword that no longer fits, names the limit, and does not go on without it", async () => {
    const api = openStep(OnboardingKeywordsStep, { ...WRITTEN, keywords: NINE });
    typeInto(inputNamed("Add keyword"), "door sign");
    const suggestion = buttonNamed("Add shop sign");
    pressPointer(suggestion);
    endPointer(suggestion, "mouseup");
    click(suggestion);
    await settle();

    expect(chosen()).toEqual([...NINE, "shop sign"]);
    expect(inputNamed("Add keyword").value).toBe("door sign");
    expect(document.body.textContent).toContain("10 is the most you can add.");
    expect(document.body.textContent).not.toContain("You already have");

    await submit();
    expect(onSaved).not.toHaveBeenCalled();
    expect(api.saves()).toEqual([]);
    expect(document.activeElement).toBe(inputNamed("Add keyword"));

    click(buttonNamed("Remove keyword 0"));
    await submit();
    expect(api.saves()).toEqual([{ keywords: [...NINE.slice(1), "shop sign", "door sign"] }]);
    expect(onSaved).toHaveBeenCalledOnce();
  });
});

describe("the competitors step", () => {
  const HOSTILE = "<img src=x onerror=alert(1)>";
  const FOUND = {
    companies: [
      {
        description: "Signs for cafes",
        linkedinUrl: "https://linkedin.com/company/initech",
        name: "Initech",
      },
      {
        description: "<a href='https://evil.example'>Free</a>",
        linkedinUrl: "https://linkedin.com/company/initech-2",
        name: `Initech ${HOSTILE}`,
      },
    ],
    status: "found",
  };

  it("adds a name, a website and a LinkedIn page without any search", async () => {
    const api = openStep(OnboardingCompetitorsStep, WRITTEN);

    addCompetitor("Acme, Inc.");
    addCompetitor("https://www.globex.example/about");
    addCompetitor("linkedin.com/company/vandelay-imports");
    expect(chosen()).toEqual(["Acme, Inc.", "globex.example", "vandelay imports"]);
    expect(document.activeElement).toBe(inputNamed(SEARCH_LABEL));
    click(buttonNamed("Remove globex.example"));

    await submit();

    expect(api.asks(SEARCH)).toBe(0);
    expect(api.saves()).toEqual([
      {
        competitors: [
          { domain: null, linkedinUrl: null, name: "Acme, Inc.", xHandle: null },
          {
            domain: null,
            linkedinUrl: "https://linkedin.com/company/vandelay-imports",
            name: "vandelay imports",
            xHandle: null,
          },
        ],
      },
    ]);
  });

  it("keeps the LinkedIn page of a company chosen from the results, which are only text", async () => {
    const api = openStep(OnboardingCompetitorsStep, WRITTEN, {
      [SEARCH]: () => Promise.resolve(FOUND),
    });

    typeInto(inputNamed(SEARCH_LABEL), "initech");
    await searchSettles();
    expect(byRole("option")).toEqual([
      "InitechSigns for cafes",
      `Initech ${HOSTILE}<a href='https://evil.example'>Free</a>`,
      'Add "initech"',
    ]);
    expect(document.querySelector("img[src='x'], a[href*='evil']")).toBeNull();

    press("ArrowDown");
    press("Enter");
    await submit();

    expect(api.saves()).toEqual([
      {
        competitors: [
          {
            domain: null,
            linkedinUrl: "https://linkedin.com/company/initech",
            name: "Initech",
            xHandle: null,
          },
        ],
      },
    ]);
  });

  it("adds the typed text on Enter, although results are shown", async () => {
    openStep(OnboardingCompetitorsStep, WRITTEN, { [SEARCH]: () => Promise.resolve(FOUND) });

    typeInto(inputNamed(SEARCH_LABEL), "initech");
    await searchSettles();
    press("Enter");

    expect(chosen()).toEqual(["initech"]);
    expect(byRole("listbox")).toEqual([]);
    expect(byRole("status")).toContain("Added initech");
  });

  it("offers the typed text with the reason when the search is refused, and closes on Escape", async () => {
    openStep(OnboardingCompetitorsStep, WRITTEN, {
      [SEARCH]: () => Promise.resolve({ reason: "limit_reached", status: "refused" }),
    });

    typeInto(inputNamed(SEARCH_LABEL), "initech");
    expect(byRole("option")).toEqual(['Add "initech"']);
    await searchSettles();
    expect(byRole("status")).toContain("You've reached the search limit. You can still add it.");

    press("Escape");
    expect(byRole("option")).toEqual([]);
    expect(inputNamed(SEARCH_LABEL).value).toBe("initech");

    press("ArrowUp");
    press("ArrowUp");
    press("Enter");
    expect(chosen()).toEqual(["initech"]);
  });

  it("says why a company is not added, and keeps the text", () => {
    openStep(OnboardingCompetitorsStep, { ...WRITTEN, competitors: [GLOBEX] });

    addCompetitor("GLOBEX Ltd");

    expect(chosen()).toEqual(["Globex"]);
    expect(byRole("status")).toContain('You already have "Globex".');
    expect(inputNamed(SEARCH_LABEL).value).toBe("GLOBEX Ltd");
    typeInto(inputNamed(SEARCH_LABEL), "GLOBE");
    expect(byRole("status")).not.toContain('You already have "Globex".');
  });

  it("closes the field at six, keeps the focus, and opens it again after a removal", () => {
    const names = ["A", "B", "C", "D", "E"];
    const competitors = names.map((name) => ({ ...GLOBEX, domain: null, name }));
    openStep(OnboardingCompetitorsStep, { ...WRITTEN, competitors });

    addCompetitor("F");
    expect(chosen()).toEqual([...names, "F"]);
    expect(document.querySelector('[role="combobox"]')).toBeNull();
    expect(document.body.textContent).toContain("6 is the most you can add.");
    expect(document.activeElement).not.toBe(document.body);

    click(buttonNamed("Remove F"));
    expect(document.activeElement).toBe(buttonNamed("Remove E"));
    expect(inputNamed(SEARCH_LABEL).value).toBe("");
  });

  it("keeps what is typed in a row, and the focus, when the row above it goes", async () => {
    const competitors = ["Initech", "Hooli"].map((name) => ({ ...GLOBEX, domain: null, name }));
    openStep(OnboardingCompetitorsStep, { ...WRITTEN, competitors });
    click(buttonNamed("Find the X account of Hooli"));
    await settle();
    click(buttonNamed("Type the X account of Hooli"));
    typeInto(inputNamed("X account of Hooli"), "@hoo");

    click(buttonNamed("Remove Initech"));

    expect(inputNamed("X account of Hooli").value).toBe("@hoo");
    expect(document.activeElement).toBe(buttonNamed("Remove Hooli"));
  });

  it("keeps what is typed in a row when its LinkedIn page is added", async () => {
    openStep(OnboardingCompetitorsStep, {
      ...WRITTEN,
      competitors: [{ ...GLOBEX, domain: null }],
    });
    for (const link of ["LinkedIn page", "X account"]) {
      click(buttonNamed(`Find the ${link} of Globex`));
      await searchSettles();
    }
    click(buttonNamed("Type the X account of Globex"));
    typeInto(inputNamed("X account of Globex"), "@glo");
    typeInto(inputNamed("LinkedIn page of Globex"), "linkedin.com/company/globex");

    click(buttonNamed("Add the LinkedIn page of Globex"));

    expect(document.querySelector("input[aria-label='LinkedIn page of Globex']")).toBeNull();
    expect(inputNamed("X account of Globex").value).toBe("@glo");
  });

  it.each([
    ["a personal page", "linkedin.com/in/jane-doe", "Use the company's own website"],
    ["a profile on X", "x.com/rival", "Use the company's own website"],
    ["a page in a directory", "https://www.crunchbase.com/organization/rival", "Use the company's"],
    ["a repeat", "Globex Ltd", 'You already have "Globex".'],
    ["the own website", "fernstudio.example", "That's your own company."],
  ])("does not go on while %s is typed, and says why", async (_case, text, reason) => {
    const product = {
      ...WRITTEN,
      competitors: [GLOBEX],
      website: "https://fernstudio.example",
    };
    const api = openStep(OnboardingCompetitorsStep, product);
    typeInto(inputNamed(SEARCH_LABEL), text);

    await submit();

    const field = inputNamed(SEARCH_LABEL);
    expect(onSaved).not.toHaveBeenCalled();
    expect(api.saves()).toEqual([]);
    expect(field.value).toBe(text);
    expect(document.activeElement).toBe(field);
    expect(field.getAttribute("aria-invalid")).toBe("true");
    const description = document.getElementById(field.getAttribute("aria-describedby") ?? "");
    expect(description?.textContent).toContain(reason);
    expect(byRole("listbox")).toEqual([]);

    typeInto(field, "");
    expect(document.body.textContent).not.toContain(reason);
    await submit();
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it("keeps a typed company when the list fills up elsewhere, and does not search for it", async () => {
    const six = ["A", "B", "C", "D", "E", "F"].map((name) => ({ ...GLOBEX, domain: null, name }));
    const api = openStep(OnboardingCompetitorsStep, { ...WRITTEN, competitors: six.slice(1) });
    typeInto(inputNamed(SEARCH_LABEL), "Initech");
    await api.store({ ...WRITTEN, competitors: six });
    await searchSettles();

    await submit();

    expect(onSaved).not.toHaveBeenCalled();
    expect(inputNamed(SEARCH_LABEL).value).toBe("Initech");
    expect(document.activeElement).toBe(inputNamed(SEARCH_LABEL));
    expect(document.body.textContent).toContain("6 is the most you can add.");
    expect(api.asks(SEARCH)).toBe(0);

    typeInto(inputNamed(SEARCH_LABEL), "");
    expect(document.querySelector('[role="combobox"]')).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
    await submit();
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it("saves what was typed but not added", async () => {
    const api = openStep(OnboardingCompetitorsStep, { ...WRITTEN, competitors: [GLOBEX] });
    typeInto(inputNamed(SEARCH_LABEL), "Initech");

    await submit();

    expect(api.saves()).toEqual([
      {
        competitors: [GLOBEX, { domain: null, linkedinUrl: null, name: "Initech", xHandle: null }],
      },
    ]);
  });
});

describe("the review step", () => {
  const CONFIRM = "Confirm and preview leads";
  const ROWS = "button[aria-expanded][aria-controls]";

  function row(name: string): HTMLButtonElement {
    const found = [...document.querySelectorAll<HTMLButtonElement>(ROWS)].find((button) =>
      button.textContent.startsWith(name),
    );

    if (found === undefined) {
      throw new Error(`No row "${name}"`);
    }

    return found;
  }

  function panelOf(name: string): HTMLElement | null {
    return document.getElementById(row(name).getAttribute("aria-controls") ?? "");
  }

  it("shows every choice, and opens one row without closing another", () => {
    openStep(ReviewStep, WRITTEN);
    const rows = [...document.querySelectorAll(ROWS)].map(({ textContent }) => textContent);

    expect(rows).toEqual([
      "Job titlesAll",
      "IndustriesAll",
      "LocationsAll",
      "Company typesAll",
      "Company sizesAll",
      "SkippedNone",
      "SignalsFunding",
      "Keywordscafe logo",
      "CompetitorsNone",
    ]);
    expect(row("Job titles").getAttribute("aria-expanded")).toBe("false");
    expect(panelOf("Job titles")?.hidden).toBe(true);

    click(row("Job titles"));
    click(row("Competitors"));
    expect(row("Job titles").getAttribute("aria-expanded")).toBe("true");
    expect(panelOf("Job titles")?.hidden).toBe(false);
    expect(panelOf("Competitors")?.hidden).toBe(false);

    click(row("Job titles"));
    expect(row("Job titles").getAttribute("aria-expanded")).toBe("false");
    expect(panelOf("Job titles")?.hidden).toBe(true);
  });

  it("saves the changes of several rows in one request, and nothing when none changed", async () => {
    const api = openStep(ReviewStep, WRITTEN);
    await submit(CONFIRM);
    expect(api.saves()).toEqual([]);
    expect(onSaved).toHaveBeenCalledOnce();

    click(row("Job titles"));
    typeInto(inputNamed("Add job title"), "Baker");
    click(row("Job titles"));
    click(row("Keywords"));
    click(buttonNamed("Remove cafe logo"));
    click(row("Company types"));
    click(buttonNamed("Startup"));
    await submit(CONFIRM);

    expect(api.saves()).toEqual([
      { keywords: [], targetCompanyTypes: ["Startup"], targetTitles: ["Baker"] },
    ]);
    expect(row("Keywords").textContent).toBe("KeywordsNone");
    expect(onSaved).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["Competitors", SEARCH_LABEL, "x.com/rival"],
    ["Keywords", "Add keyword", "?!"],
  ])(
    "opens the row of %s again when something typed there can't be added",
    async (name, label, text) => {
      const api = openStep(ReviewStep, WRITTEN);
      click(row(name));
      typeInto(inputNamed(label), text);
      click(row(name));
      expect(panelOf(name)?.hidden).toBe(true);

      await submit(CONFIRM);

      expect(onSaved).not.toHaveBeenCalled();
      expect(api.saves()).toEqual([]);
      expect(panelOf(name)?.hidden).toBe(false);
      expect(document.activeElement).toBe(inputNamed(label));
      expect(inputNamed(label).value).toBe(text);

      click(row(name));
      await submit(CONFIRM);
      expect(panelOf(name)?.hidden).toBe(false);

      typeInto(inputNamed(label), "");
      expect(panelOf(name)?.hidden).toBe(false);
      await submit(CONFIRM);
      expect(onSaved).toHaveBeenCalledOnce();
    },
  );

  it("offers no second preview", async () => {
    openStep(ReviewStep, { ...WRITTEN, preview: "started" });

    await submit("Confirm and continue");

    expect(onSaved).toHaveBeenCalledOnce();
  });

  it("stays with everything that was changed when the save fails", async () => {
    openStep(ReviewStep, WRITTEN, { [SAVE]: () => Promise.resolve(undefined) });
    click(row("Competitors"));
    addCompetitor("Initech");

    await submit(CONFIRM);

    expect(onSaved).not.toHaveBeenCalled();
    expect(row("Competitors").textContent).toBe("CompetitorsInitech");
    expect(chosen()).toContain("Initech");
    expect(buttonNamed(CONFIRM).disabled).toBe(false);
  });
});

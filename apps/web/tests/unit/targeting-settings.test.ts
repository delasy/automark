// @vitest-environment happy-dom
import { time } from "@huglead/shared/constants";
import type { OrganizationDto, ProductDto } from "@huglead/shared/dtos";
import { UpdateProductBodySchema } from "@huglead/shared/validators";
import { act, createElement, type ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProductSection } from "../../src/components/organizations/product/ProductSettingsPage";
import { CompetitorsForm } from "../../src/components/organizations/targeting/CompetitorsForm";
import { SignalsForm } from "../../src/components/organizations/targeting/SignalsForm";
import { TargetingPageForm } from "../../src/components/organizations/targeting/TargetingPageForm";
import { hasUnsavedChanges, unsavedChangesStore } from "../../src/lib/unsaved-changes";
import { ActiveOrganizationProvider } from "../../src/providers/ActiveOrganizationProvider";
import {
  afterTimers,
  buttonNamed,
  click,
  endPointer,
  inputNamed,
  mount,
  press as pressKey,
  pressPointer,
  typeInto,
  unmountAll,
} from "../support/dom";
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

const OLD_ONBOARDING = productFixture({
  idealCustomer: "Owners of small studios",
  name: "Acme",
  offer: "Reminds late payers",
  onboardingStep: null,
  status: "ready",
  trackedEvents: ["funding"],
  website: "https://acme.example",
});

const DRAFT = {
  targetCompanySizes: ["1-10"],
  targetCompanyTypes: [],
  targetIndustries: ["Design"],
  targetLocations: ["Ireland"],
  targetTitles: ["Studio owner"],
};

const ASK = "POST targeting-draft";
const SAVE = "PATCH product";
const SUGGEST = "Suggest from my profile";

type Answers = Parameters<typeof createProductApi>[1];
type Form = ComponentType<ProductSection>;

interface Settings {
  answers?: Answers;
  canManage?: boolean;
  isLapsed?: boolean;
  product?: ProductDto;
}

function open(
  form: Form,
  { answers = {}, canManage = true, isLapsed = false, product = OLD_ONBOARDING }: Settings = {},
) {
  function Page() {
    const stored = useStoredProduct();

    return stored === null
      ? null
      : createElement(form, {
          canManage,
          isLapsed,
          organizationId: ORGANIZATION_ID,
          product: stored,
        });
  }

  const api = createProductApi(product, answers);
  const page = createElement(ActiveOrganizationProvider, {
    children: createElement(Page),
    organization: ORGANIZATION,
  });
  mount(createElement(api.Provider, null, page));

  return api;
}

function saves(product: ProductDto): Answers {
  return {
    [SAVE]: (body) => Promise.resolve({ ...product, ...UpdateProductBodySchema.parse(body) }),
  };
}

function settle(): Promise<void> {
  return act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

async function press(name: string): Promise<void> {
  click(buttonNamed(name));
  await settle();
}

function askedLater() {
  let resolveAsk: (answer: unknown) => void = () => undefined;

  return {
    answer: () => {
      resolveAsk({ draft: DRAFT, status: "written" });
      return settle();
    },
    answers: { [ASK]: () => new Promise((resolve) => (resolveAsk = resolve)) },
  };
}

function pageText(): string {
  return document.body.textContent;
}

function chosen(): string[] {
  return [...document.querySelectorAll("button[aria-label^='Remove ']")].map(
    (button) => button.getAttribute("aria-label")?.replace("Remove ", "") ?? "",
  );
}

function areFieldsLocked(): boolean {
  return document.querySelector("fieldset")?.disabled ?? false;
}

function isUnsaved(): boolean {
  return hasUnsavedChanges(unsavedChangesStore.getState());
}

function switchOf(event: string): HTMLButtonElement {
  const label = [...document.querySelectorAll("label")].find(({ textContent }) =>
    textContent.startsWith(event),
  );
  const found = document.getElementById(label?.htmlFor ?? "");

  if (found instanceof HTMLButtonElement) {
    return found;
  }

  throw new Error(`No switch "${event}"`);
}

afterEach(() => {
  unmountAll();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("the first targeting of an organization that already has leads", () => {
  it("asks for nothing and changes nothing by being opened", async () => {
    const api = open(TargetingPageForm);
    await settle();

    expect(api.calls).toEqual([]);
    expect(isUnsaved()).toBe(false);
    expect(buttonNamed("Save").disabled).toBe(true);
    expect(pageText()).toContain("looks for everyone who shows a need");
    expect(pageText()).not.toContain("When you save:");
  });

  it("fills in a suggestion unsaved, says what saving does, and takes it back", async () => {
    const { answer, answers } = askedLater();
    const api = open(TargetingPageForm, { answers });

    await press(SUGGEST);
    expect(pageText()).toContain("Reading your profile");
    expect(areFieldsLocked()).toBe(true);
    await answer();

    expect(api.names()).toEqual([ASK]);
    expect(chosen()).toEqual(["Studio owner", "Design", "Ireland"]);
    expect(buttonNamed("1\u201310").getAttribute("aria-pressed")).toBe("true");
    expect(pageText()).toContain("Nothing is saved yet");
    expect(pageText()).toContain("When you save:New leads have to fit.");
    expect(isUnsaved()).toBe(true);

    await press("Undo");
    expect(chosen()).toEqual([]);
    expect(isUnsaved()).toBe(false);
    expect(buttonNamed(SUGGEST)).toBeDefined();
  });

  it("saves the suggestion with what was changed in it, and has nothing left to ask", async () => {
    const api = open(TargetingPageForm, {
      answers: {
        ...saves(OLD_ONBOARDING),
        [ASK]: async () => ({ draft: DRAFT, status: "written" }),
      },
    });

    await press(SUGGEST);
    click(buttonNamed("Remove Design"));
    await press("Save");

    expect(api.calls.at(-1)).toEqual({
      body: {
        targetCompanySizes: ["1-10"],
        targetLocations: ["Ireland"],
        targetTitles: ["Studio owner"],
      },
      name: SAVE,
    });
    expect(toast.success).toHaveBeenCalledWith("Saved");
    expect(isUnsaved()).toBe(false);
    expect(pageText()).not.toContain("Nothing is saved yet");
    expect(() => buttonNamed(SUGGEST)).toThrow();
  });

  it("gives back a title that was typed right before asking", async () => {
    const { answer, answers } = askedLater();
    open(TargetingPageForm, { answers });
    typeInto(inputNamed("Add job title"), "Baker");
    const suggest = buttonNamed(SUGGEST);
    pressPointer(suggest);
    endPointer(suggest, "mouseup");
    click(suggest);
    await afterTimers();
    expect(pageText()).toContain("Reading your profile");
    await answer();
    expect(chosen()).toEqual(["Studio owner", "Design", "Ireland"]);

    await press("Undo");

    expect(chosen()).toEqual(["Baker"]);
  });

  it("takes no suggestion back while it is being saved", async () => {
    open(TargetingPageForm, {
      answers: {
        [ASK]: async () => ({ draft: DRAFT, status: "written" }),
        [SAVE]: () => new Promise(() => undefined),
      },
    });
    await press(SUGGEST);

    await press("Save");

    expect(buttonNamed("Undo").disabled).toBe(true);
  });

  it.each([
    ["the day's limit", { reason: "limit_reached", status: "refused" }, "today's limit"],
    ["a build", { reason: "not_ready", status: "refused" }, "being written right now"],
    ["a vague profile", { reason: "not_understood", status: "refused" }, "who buys from you"],
    ["a broken request", undefined, "nothing was changed"],
  ])("explains %s, and leaves the fields open", async (_case, answer, text) => {
    open(TargetingPageForm, { answers: { [ASK]: () => Promise.resolve(answer) } });

    await press(SUGGEST);

    expect(pageText()).toContain(text);
    expect(areFieldsLocked()).toBe(false);
    expect(isUnsaved()).toBe(false);
  });

  it("asks for nothing while a save is on its way", async () => {
    const api = open(TargetingPageForm, {
      answers: { [SAVE]: () => new Promise(() => undefined) },
    });
    typeInto(inputNamed("Add company or word"), "Students");
    await press("Save");
    expect(buttonNamed(SUGGEST).getAttribute("aria-disabled")).toBe("true");

    await press(SUGGEST);

    expect(api.names()).toEqual([SAVE]);
  });

  it("leads to the company profile while nothing is known to suggest from", () => {
    open(TargetingPageForm, {
      product: productFixture({ onboardingStep: null, status: "needs_description" }),
    });

    expect(document.querySelector("a[href='/acme/settings/profile']")).not.toBeNull();
    expect(() => buttonNamed(SUGGEST)).toThrow();
  });
});

describe("saving targeting settings", () => {
  const TARGETED: ProductDto = { ...OLD_ONBOARDING, targetTitles: ["Owner"] };

  it("counts a typed title as unsaved, and saves it with the others", async () => {
    const api = open(TargetingPageForm, { answers: saves(TARGETED), product: TARGETED });
    expect(() => buttonNamed(SUGGEST)).toThrow();

    typeInto(inputNamed("Add job title"), "Chef");
    expect(isUnsaved()).toBe(true);
    await press("Save");

    expect(api.calls).toEqual([{ body: { targetTitles: ["Owner", "Chef"] }, name: SAVE }]);
    expect(chosen()).toEqual(["Owner", "Chef"]);
    expect(isUnsaved()).toBe(false);

    await api.store({ ...TARGETED, targetTitles: ["Lawyer"] });
    expect(chosen()).toEqual(["Lawyer"]);
    expect(isUnsaved()).toBe(false);
  });

  it("keeps everything after a failed save, and says so", async () => {
    open(TargetingPageForm, { product: TARGETED });
    click(buttonNamed("Remove Owner"));

    await press("Save");

    expect(toast.error).toHaveBeenCalledOnce();
    expect(toast.success).not.toHaveBeenCalled();
    expect(chosen()).toEqual([]);
    expect(buttonNamed("Save").disabled).toBe(false);
    expect(isUnsaved()).toBe(true);
  });

  it("does not save a typed company that can't be added, and names the reason", async () => {
    const api = open(CompetitorsForm);
    typeInto(inputNamed("Company name, website or LinkedIn page"), "acme.example");
    expect(isUnsaved()).toBe(true);

    await press("Save");

    expect(api.calls).toEqual([]);
    expect(toast.success).not.toHaveBeenCalled();
    expect(pageText()).toContain("That's your own company.");
  });
});

describe("signals and keywords", () => {
  it("sends the events only once one was switched, and says what stops", async () => {
    const api = open(SignalsForm, { answers: saves(OLD_ONBOARDING) });
    click(switchOf("Funding"));
    expect(pageText()).toContain("Huglead stops looking for: Funding.");
    click(switchOf("Funding"));
    expect(isUnsaved()).toBe(false);
    expect(pageText()).not.toContain("When you save:");

    click(switchOf("New job"));
    await press("Save");

    expect(api.calls).toEqual([{ body: { trackedEvents: ["funding", "job_change"] }, name: SAVE }]);
    expect(switchOf("New job").getAttribute("aria-checked")).toBe("true");
  });

  it("suggests keywords to an organization that never had any", async () => {
    const product = { ...OLD_ONBOARDING, keywordSuggestions: ["late invoice"] };
    open(SignalsForm, {
      answers: { "POST keyword-suggestions": async () => ({ added: 1, product, status: "found" }) },
    });

    await press("Suggest keywords");
    click(buttonNamed("Add late invoice"));

    expect(chosen()).toEqual(["late invoice"]);
    expect(isUnsaved()).toBe(true);
    expect(buttonNamed("Suggest more")).toBeDefined();
  });
});

describe("competitors", () => {
  const LINKED = {
    domain: null,
    linkedinUrl: "https://linkedin.com/company/globex",
    name: "Globex",
    xHandle: null,
  };

  it("mentions X only once a competitor's account there is known", async () => {
    const product = { ...OLD_ONBOARDING, competitors: [LINKED] };
    const api = open(CompetitorsForm, { product });
    expect(pageText()).toContain("engage with them on LinkedIn.");

    await api.store({ ...product, competitors: [{ ...LINKED, xHandle: "globex" }] });

    expect(pageText()).toContain("on LinkedIn, and on X where it knows their account.");
    expect(pageText()).toContain("@globex");
  });
});

describe("an owner whose plan has lapsed", () => {
  it("is asked nothing the plan has to pay for, and still saves keywords", async () => {
    const product = { ...OLD_ONBOARDING, keywordSuggestions: ["late invoice"] };
    const api = open(SignalsForm, { answers: saves(product), isLapsed: true, product });
    expect(() => buttonNamed("Suggest more")).toThrow();

    click(buttonNamed("Add late invoice"));
    expect(pageText()).not.toContain("When you save:");
    await press("Save");

    expect(api.calls).toEqual([{ body: { keywords: ["late invoice"] }, name: SAVE }]);
  });

  it("has no empty suggestions to look at", () => {
    open(SignalsForm, { isLapsed: true });

    expect(pageText()).not.toContain("Suggestions");
  });

  it.each([
    ["searches companies while paying", false, ["GET companies"]],
    ["searches no company, and still adds what is typed", true, []],
  ])("%s", async (_case, isLapsed, asked) => {
    vi.useFakeTimers();
    const api = open(CompetitorsForm, { isLapsed });

    typeInto(inputNamed("Company name, website or LinkedIn page"), "Globex");
    await act(() => vi.advanceTimersByTimeAsync(1000));

    expect(api.names()).toEqual(asked);
    expect(pageText()).toContain('Add "Globex"');
  });

  it("reads that a competitor without a page can't be watched, and may save it", async () => {
    const api = open(CompetitorsForm, { answers: saves(OLD_ONBOARDING), isLapsed: true });
    typeInto(inputNamed("Company name, website or LinkedIn page"), "Globex");
    expect(pageText()).toContain("can't watch: Globex. Add one in the list.");

    await press("Save");

    expect(api.names()).toEqual([SAVE]);
    expect(chosen()).toEqual(["Globex"]);
  });
});

describe("a competitor without a LinkedIn page", () => {
  const GLOBEX = { domain: null, linkedinUrl: null, name: "Globex", xHandle: null };
  const HQ = "https://linkedin.com/company/globex-hq";
  const product = { ...OLD_ONBOARDING, competitors: [GLOBEX] };

  async function find(companies: object[]) {
    vi.useFakeTimers();
    const api = open(CompetitorsForm, {
      answers: {
        ...saves(product),
        "GET companies": () => Promise.resolve({ companies, status: "found" }),
      },
      product,
    });
    click(buttonNamed("Find the LinkedIn page of Globex"));
    await act(() => vi.advanceTimersByTimeAsync(1000));
    await act(() => vi.advanceTimersByTimeAsync(1000));
    vi.useRealTimers();

    return api;
  }

  it("gets the page that is chosen for it, and none before", async () => {
    const api = await find([
      { description: "Rockets", linkedinUrl: HQ, name: "Globex Worldwide" },
      { description: null, linkedinUrl: "https://linkedin.com/company/globe", name: "Globe" },
    ]);
    expect(pageText()).toContain("Rockets");
    expect(isUnsaved()).toBe(false);

    click(buttonNamed("Choose Globex Worldwide"));
    expect(pageText()).toContain("Added the LinkedIn page of Globex");
    expect(pageText()).not.toContain("Not watched on LinkedIn");
    await press("Save");

    expect(api.calls.at(-1)).toEqual({
      body: { competitors: [{ ...GLOBEX, linkedinUrl: HQ }] },
      name: SAVE,
    });
  });

  it("takes a pasted page when none of those found is its own", async () => {
    const api = await find([
      { description: null, linkedinUrl: "https://linkedin.com/company/globe", name: "Globe" },
    ]);
    click(buttonNamed("None of these"));
    expect(() => buttonNamed("Choose Globe")).toThrow();
    expect(isUnsaved()).toBe(false);
    const page = inputNamed("LinkedIn page of Globex");
    expect(document.activeElement).toBe(page);

    typeInto(page, "globex.example");
    click(buttonNamed("Add the LinkedIn page of Globex"));
    expect(pageText()).toContain("Use a company page, such as linkedin.com/company/acme.");
    expect(isUnsaved()).toBe(false);

    typeInto(page, "www.linkedin.com/company/Globex-HQ/about");
    pressKey("Enter");
    expect(pageText()).toContain("Added the LinkedIn page of Globex");
    await press("Save");

    expect(api.calls.at(-1)).toEqual({
      body: { competitors: [{ ...GLOBEX, linkedinUrl: HQ }] },
      name: SAVE,
    });
  });

  it("says when LinkedIn has no such company, and takes its page", async () => {
    await find([]);

    expect(pageText()).toContain("No company found on LinkedIn. Paste its LinkedIn page.");
    expect(inputNamed("LinkedIn page of Globex")).toBeDefined();
  });

  it("takes a pasted page in a full list, also while the plan has lapsed", () => {
    const others = Array.from({ length: 5 }, (_, index) => ({
      ...GLOBEX,
      linkedinUrl: `https://linkedin.com/company/other-${String(index)}`,
      name: `Other ${String(index)}`,
    }));
    open(CompetitorsForm, {
      isLapsed: true,
      product: { ...product, competitors: [GLOBEX, ...others] },
    });

    typeInto(inputNamed("LinkedIn page of Globex"), HQ);
    click(buttonNamed("Add the LinkedIn page of Globex"));

    expect(pageText()).toContain("Added the LinkedIn page of Globex");
    expect(pageText()).not.toContain("Not watched on LinkedIn");
  });
});

describe("a competitor without an X account", () => {
  const PAGE = "https://linkedin.com/company/globex";
  const GLOBEX = { domain: null, linkedinUrl: PAGE, name: "Globex", xHandle: null };
  const product = { ...OLD_ONBOARDING, competitors: [GLOBEX] };

  function openWith(answer: object, listed: readonly (typeof GLOBEX)[] = [GLOBEX]) {
    return open(CompetitorsForm, {
      answers: {
        ...saves(product),
        "GET companies": () =>
          Promise.resolve({
            companies: [{ description: null, linkedinUrl: PAGE, name: "Globex" }],
            status: "found",
          }),
        "GET x-account": () => Promise.resolve(answer),
      },
      product: { ...product, competitors: [...listed] },
    });
  }

  async function settle(): Promise<void> {
    await act(() => vi.advanceTimersByTimeAsync(1000));
    await act(() => vi.advanceTimersByTimeAsync(1000));
  }

  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("is asked about right after it was picked, and gets the account only when confirmed", async () => {
    const api = openWith({ status: "found", xHandle: "globexhq" }, []);
    typeInto(inputNamed("Company name, website or LinkedIn page"), "Globex");
    await settle();
    pressKey("ArrowDown");
    pressKey("Enter");
    await settle();
    expect(api.names()).toEqual(["GET companies", "GET x-account"]);
    expect(pageText()).toContain("Is @globexhq its X account?");
    expect(pageText()).not.toContain("follows the X accounts");

    click(buttonNamed("Add @globexhq to Globex"));
    expect(pageText()).toContain("Added the X account of Globex");
    expect(pageText()).not.toContain("Not watched on X");
    vi.useRealTimers();
    await press("Save");

    expect(api.calls.at(-1)).toEqual({
      body: { competitors: [{ ...GLOBEX, xHandle: "globexhq" }] },
      name: SAVE,
    });
  });

  it("is not asked about again after the found one was declined", async () => {
    openWith({ status: "found", xHandle: "globexhq" }, [
      { ...GLOBEX, linkedinUrl: "https://linkedin.com/company/hooli", name: "Hooli" },
    ]);
    typeInto(inputNamed("Company name, website or LinkedIn page"), "Globex");
    await settle();
    pressKey("ArrowDown");
    pressKey("Enter");
    await settle();
    click(buttonNamed("@globexhq is not the X account of Globex"));

    click(buttonNamed("Remove Hooli"));
    await settle();

    expect(pageText()).not.toContain("Is @globexhq its X account?");
    expect(inputNamed("X account of Globex")).toBeDefined();
  });

  it("is looked up only when asked, and takes a typed account instead of the found one", async () => {
    const api = openWith({ status: "found", xHandle: "globe" });
    await settle();
    expect(api.names()).toEqual([]);
    click(buttonNamed("Find the X account of Globex"));
    await settle();
    click(buttonNamed("@globe is not the X account of Globex"));
    const account = inputNamed("X account of Globex");
    expect(document.activeElement).toBe(account);

    typeInto(account, "globex.example");
    click(buttonNamed("Add the X account of Globex"));
    expect(pageText()).toContain("Use an X account, such as @acme.");
    expect(isUnsaved()).toBe(false);

    typeInto(account, "https://x.com/GlobexHQ");
    pressKey("Enter");
    vi.useRealTimers();
    await press("Save");

    expect(api.calls.at(-1)).toEqual({
      body: { competitors: [{ ...GLOBEX, xHandle: "GlobexHQ" }] },
      name: SAVE,
    });
  });

  it.each([
    [{ status: "found", xHandle: null }, "No X account found."],
    [{ reason: "limit_reached", status: "refused" }, "You've reached the search limit."],
  ])("can be typed in when none is found: %j", async (answer, text) => {
    openWith(answer);
    click(buttonNamed("Find the X account of Globex"));
    await settle();
    expect(pageText()).toContain(text);

    click(buttonNamed("Type the X account of Globex"));

    expect(inputNamed("X account of Globex")).toBeDefined();
  });

  it("refuses the account of another competitor", async () => {
    openWith({ status: "found", xHandle: "hooli" }, [
      GLOBEX,
      { ...GLOBEX, linkedinUrl: "https://linkedin.com/company/hooli", name: "Hooli" },
    ]);
    click(buttonNamed("Find the X account of Hooli"));
    await settle();
    click(buttonNamed("Add @hooli to Hooli"));
    click(buttonNamed("Find the X account of Globex"));
    await settle();

    click(buttonNamed("Add @hooli to Globex"));

    expect(pageText()).toContain('That\'s the X account of "Hooli".');
  });

  it("is only typed in while the plan has lapsed", () => {
    open(CompetitorsForm, { isLapsed: true, product });
    expect(() => buttonNamed("Find the X account of Globex")).toThrow();

    click(buttonNamed("Type the X account of Globex"));

    expect(inputNamed("X account of Globex")).toBeDefined();
  });
});

describe("a keyword that a source has no room for", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  async function settlePage(): Promise<void> {
    await act(() => vi.advanceTimersByTimeAsync(1000));
    await act(() => vi.advanceTimersByTimeAsync(1000));
  }

  it("is named until it is removed", async () => {
    const keywords = ["late invoice", "unpaid work"];
    const product = { ...OLD_ONBOARDING, keywords };
    const waiting = [{ keyword: "unpaid work", sources: ["linkedin"] }];
    open(SignalsForm, {
      answers: { "GET keywords-without-room": () => Promise.resolve(waiting) },
      product,
    });
    await settlePage();
    expect(pageText()).toContain("LinkedIn has no room left for these: unpaid work.");

    click(buttonNamed("Remove unpaid work"));

    expect(pageText()).not.toContain("no room left");
  });

  it("is named soon after it was removed and added again", async () => {
    const product = { ...OLD_ONBOARDING, keywords: ["late invoice", "unpaid work"] };
    let waiting: unknown[] = [];
    open(SignalsForm, {
      answers: { ...saves(product), "GET keywords-without-room": () => Promise.resolve(waiting) },
      product,
    });
    await settlePage();
    click(buttonNamed("Remove unpaid work"));
    click(buttonNamed("Save"));
    await settlePage();
    typeInto(inputNamed("Add keyword"), "unpaid work");
    click(buttonNamed("Save"));
    await settlePage();
    expect(pageText()).not.toContain("no room left");

    waiting = [{ keyword: "unpaid work", sources: ["linkedin"] }];
    await act(() => vi.advanceTimersByTimeAsync(time.FIFTEEN_SECONDS));

    expect(pageText()).toContain("LinkedIn has no room left for these: unpaid work.");
  });

  it("is not asked about without a keyword, or while the plan has lapsed", async () => {
    const api = open(SignalsForm);
    const lapsed = open(SignalsForm, {
      isLapsed: true,
      product: { ...OLD_ONBOARDING, keywords: ["late invoice"] },
    });
    await settlePage();

    expect([...api.calls, ...lapsed.calls]).toEqual([]);
  });
});

describe("a member without rights", () => {
  const FILLED: ProductDto = {
    ...OLD_ONBOARDING,
    competitors: [{ domain: "globex.example", linkedinUrl: null, name: "Globex", xHandle: null }],
    keywords: ["late invoice"],
    targetCompanySizes: ["1-10"],
    targetTitles: ["Owner"],
  };

  it.each<[string, Form, string[]]>([
    [
      "targeting",
      TargetingPageForm,
      ["Owner", "All industries", "1\u201310", "Nobody is skipped."],
    ],
    ["signals and keywords", SignalsForm, ["late invoice"]],
    ["competitors", CompetitorsForm, ["Globex", "globex.example"]],
  ])("reads %s, and has nothing to press or type in", (_page, form, texts) => {
    open(form, { canManage: false, product: FILLED });

    for (const text of texts) {
      expect(pageText()).toContain(text);
    }

    expect(document.querySelectorAll("button:enabled, input:enabled")).toHaveLength(0);
    expect(() => buttonNamed("Save")).toThrow();
  });

  it("is not offered a suggestion", () => {
    open(TargetingPageForm, { canManage: false });

    expect(pageText()).not.toContain("Choose who Huglead looks for");
    expect(pageText()).toContain("Anyone can be a lead.");
  });
});

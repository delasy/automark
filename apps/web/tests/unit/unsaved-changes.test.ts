// @vitest-environment happy-dom
import { act, createElement, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  useHasSeveralUnsavedForms,
  useIsAskingToLeave,
  useUnsavedChanges,
} from "../../src/hooks/useUnsavedChanges";
import {
  guardLeaving,
  hasUnsavedChanges,
  leaveFreely,
  leaveOnceSure,
  leavePage,
  stayOnPage,
  unsavedChangesStore,
} from "../../src/lib/unsaved-changes";
import { mount, unmountAll } from "../support/dom";

const PAGE = "https://huglead.test/acme/settings";
const OTHER_PAGE = "https://huglead.test/acme/connect?tab=all#top";

interface Destination {
  key: string;
  sameDocument: boolean;
  url: string;
}

interface TraversalInit {
  cancelable?: boolean;
  destination?: Partial<Destination>;
  navigationType?: string;
}

interface PageProps {
  initiallyUnsaved: ReadonlyArray<boolean>;
}

interface FormProps {
  isUnsaved: boolean;
}

const wasStopped: boolean[] = [];
const open = vi.fn<(href: string) => void>();
const traverseTo = vi.fn<(key: string) => void>();
let navigation: EventTarget;
let stopGuarding: () => void;
let hasSeveral: boolean;
let isAsking: boolean;
let setUnsaved: (unsaved: ReadonlyArray<boolean>) => void;

function Form({ isUnsaved }: Readonly<FormProps>): ReactNode {
  useUnsavedChanges(isUnsaved);
  return null;
}

function Page({ initiallyUnsaved }: Readonly<PageProps>): ReactNode {
  const [unsaved, setForms] = useState(initiallyUnsaved);
  hasSeveral = useHasSeveralUnsavedForms();
  isAsking = useIsAskingToLeave();
  setUnsaved = setForms;

  return unsaved.map((isUnsaved, index) => createElement(Form, { isUnsaved, key: String(index) }));
}

function openForms(...initiallyUnsaved: ReadonlyArray<boolean>): void {
  mount(createElement(Page, { initiallyUnsaved }));
}

function saveForms(...unsaved: ReadonlyArray<boolean>): void {
  act(() => setUnsaved(unsaved));
}

function clickLink(attributes: Readonly<Record<string, string>>, init: MouseEventInit = {}): void {
  const link = document.createElement("a");
  const label = document.createElement("span");
  Object.entries(attributes).forEach(([name, value]) => link.setAttribute(name, value));
  link.append(label);
  document.body.append(link);
  link.addEventListener("click", (event) => {
    wasStopped.push(event.defaultPrevented);
    event.preventDefault();
  });

  act(() => {
    label.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
  });
}

function goBack({
  cancelable = true,
  destination,
  navigationType = "traverse",
}: TraversalInit = {}) {
  const event = Object.assign(new Event("navigate", { cancelable }), {
    destination: { key: "before", sameDocument: true, url: OTHER_PAGE, ...destination },
    navigationType,
  });
  act(() => navigation.dispatchEvent(event));
  return event;
}

function closeTab(): Event {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event;
}

beforeEach(() => {
  window.location.href = PAGE;
  navigation = Object.assign(new EventTarget(), { traverseTo });
  Reflect.set(window, "navigation", navigation);
  stopGuarding = guardLeaving(open);
});

afterEach(() => {
  stopGuarding();
  unmountAll();
  Reflect.deleteProperty(window, "navigation");
  open.mockReset();
  traverseTo.mockReset();
  wasStopped.length = 0;
});

describe("leaving a page with unsaved changes", () => {
  it("asks on an in-app link, and stays with the changes still guarded", () => {
    openForms(true);

    clickLink({ href: OTHER_PAGE });

    expect(wasStopped, "the link itself should not open the page").toEqual([true]);
    expect(isAsking).toBe(true);
    act(stayOnPage);
    expect(isAsking).toBe(false);
    expect(open).not.toHaveBeenCalled();
    expect(hasUnsavedChanges(unsavedChangesStore.getState())).toBe(true);
  });

  it("opens the link's page once the user leaves, without asking again on the way", () => {
    openForms(true);
    clickLink({ href: OTHER_PAGE });

    act(leavePage);

    expect(open).toHaveBeenCalledExactlyOnceWith("/acme/connect?tab=all#top");
    expect(isAsking).toBe(false);
    expect(closeTab().defaultPrevented).toBe(false);
  });

  it("asks when the browser goes back, and goes there once the user leaves", () => {
    openForms(true);

    expect(goBack().defaultPrevented).toBe(true);
    expect(isAsking).toBe(true);
    act(leavePage);

    expect(traverseTo).toHaveBeenCalledExactlyOnceWith("before");
    expect(goBack().defaultPrevented).toBe(false);
  });

  it("lets the browser ask when the tab closes", () => {
    openForms(true);

    expect(closeTab().defaultPrevented).toBe(true);
    expect(isAsking, "the page's own question should stay closed").toBe(false);
  });

  it("asks before anything else that leaves the page, and does it once the user leaves", () => {
    const logOut = vi.fn<() => void>();
    openForms(true);

    act(() => leaveOnceSure(logOut));
    expect(isAsking).toBe(true);
    expect(logOut).not.toHaveBeenCalled();
    act(leavePage);

    expect(logOut).toHaveBeenCalledOnce();
    expect(isAsking).toBe(false);
  });

  it("asks until every form on the page is saved", () => {
    openForms(true, true);

    saveForms(true, false);
    expect(closeTab().defaultPrevented).toBe(true);
    saveForms(false, false);
    expect(closeTab().defaultPrevented).toBe(false);
  });

  it("knows whether another form is unsaved too", () => {
    openForms(true, false);
    expect(hasSeveral).toBe(false);

    saveForms(true, true);
    expect(hasSeveral).toBe(true);
    saveForms(false, true);
    expect(hasSeveral).toBe(false);
  });

  it("closes the question when the changes are saved meanwhile", () => {
    openForms(true);
    clickLink({ href: OTHER_PAGE });
    expect(isAsking).toBe(true);

    saveForms(false);

    expect(isAsking).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });

  it("guards the next change after the user left freely", () => {
    openForms(true);
    act(leaveFreely);
    expect(closeTab().defaultPrevented).toBe(false);

    saveForms(false);
    saveForms(true);
    expect(closeTab().defaultPrevented).toBe(true);
  });

  it("ignores leaving freely while nothing is unsaved", () => {
    act(leaveFreely);
    openForms(true);

    expect(closeTab().defaultPrevented).toBe(true);
  });
});

describe("leaving without a question", () => {
  it("never asks while the forms are clean", () => {
    const logOut = vi.fn<() => void>();
    openForms(false);
    clickLink({ href: OTHER_PAGE });
    act(() => leaveOnceSure(logOut));

    expect(wasStopped).toEqual([false]);
    expect(goBack().defaultPrevented).toBe(false);
    expect(closeTab().defaultPrevented).toBe(false);
    expect(logOut).toHaveBeenCalledOnce();
    expect(isAsking).toBe(false);
  });

  it.each<[string, Readonly<Record<string, string>>, MouseEventInit]>([
    ["opens a new tab", { href: OTHER_PAGE, target: "_blank" }, {}],
    ["is a download", { download: "", href: OTHER_PAGE }, {}],
    ["is the current page", { href: PAGE }, {}],
    ["is a place on the current page", { href: "#website" }, {}],
    ["leads to another site", { href: "https://acme.example/acme/connect" }, {}],
    ["writes an email", { href: "mailto:support@huglead.test" }, {}],
    ["has no address", {}, {}],
    ["is clicked with Ctrl", { href: OTHER_PAGE }, { ctrlKey: true }],
    ["is clicked with Command", { href: OTHER_PAGE }, { metaKey: true }],
    ["is clicked with Shift", { href: OTHER_PAGE }, { shiftKey: true }],
    ["is clicked with Alt", { href: OTHER_PAGE }, { altKey: true }],
    ["is clicked with the middle button", { href: OTHER_PAGE }, { button: 1 }],
  ])("does not ask when the link %s", (_reason, attributes, init) => {
    openForms(true);
    clickLink(attributes, init);

    expect(wasStopped).toEqual([false]);
    expect(isAsking).toBe(false);
  });

  it("asks on a link that names its own tab", () => {
    openForms(true);
    clickLink({ href: OTHER_PAGE, target: "_self" });

    expect(isAsking).toBe(true);
  });

  it("does not ask on a click that is no element's", () => {
    openForms(true);
    act(() => document.dispatchEvent(new MouseEvent("click", { bubbles: true })));

    expect(isAsking).toBe(false);
  });

  it.each<[string, TraversalInit]>([
    ["the page's own redirect", { navigationType: "replace" }],
    ["a step the browser does not let a page stop", { cancelable: false }],
    ["a step to another document", { destination: { sameDocument: false } }],
    ["a step within the page", { destination: { url: `${PAGE}#website` } }],
  ])("does not ask on %s", (_step, traversal) => {
    openForms(true);

    expect(goBack(traversal).defaultPrevented).toBe(false);
    expect(isAsking).toBe(false);
  });

  it("works in a browser without the Navigation API", () => {
    stopGuarding();
    Reflect.deleteProperty(window, "navigation");
    stopGuarding = guardLeaving(open);
    openForms(true);

    clickLink({ href: OTHER_PAGE });
    expect(isAsking).toBe(true);
  });

  it("stops asking once the guard is gone", () => {
    openForms(true);
    stopGuarding();

    clickLink({ href: OTHER_PAGE });
    expect(wasStopped).toEqual([false]);
    expect(goBack().defaultPrevented).toBe(false);
    expect(closeTab().defaultPrevented).toBe(false);
  });
});

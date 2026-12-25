import { afterEach, describe, expect, it } from "vitest";
import { focusEdge, trapTab } from "../src/focus-trap.js";

interface TrapPanel {
  first: HTMLButtonElement;
  last: HTMLButtonElement;
  panel: HTMLElement;
}

type HideWrapper = (wrapper: HTMLElement) => void;

function button(label: string): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = label;
  return element;
}

function renderPanel(hide: HideWrapper): TrapPanel {
  const panel = document.createElement("aside");
  panel.tabIndex = -1;

  const hiddenPane = document.createElement("div");
  hiddenPane.append(button("Hidden organization switcher"));
  hide(hiddenPane);

  const first = button("Shown organization switcher");
  const last = button("Account menu");
  panel.append(hiddenPane, first, last);
  document.body.append(panel);

  return { first, last, panel };
}

function pressTab(panel: HTMLElement, shiftKey: boolean): void {
  trapTab(panel, new KeyboardEvent("keydown", { cancelable: true, key: "Tab", shiftKey }));
}

const hideByInert: HideWrapper = (wrapper) => wrapper.setAttribute("inert", "");
const hideByVisibility: HideWrapper = (wrapper) => {
  wrapper.style.visibility = "hidden";
};

afterEach(() => {
  document.body.replaceChildren();
});

describe("focus trap", () => {
  it.each([
    ["an inert ancestor", hideByInert],
    ["a visibility: hidden ancestor", hideByVisibility],
  ])("wraps Tab from the last control to the first one the user can reach past %s", (_, hide) => {
    const { first, last, panel } = renderPanel(hide);
    last.focus();

    pressTab(panel, false);

    expect(document.activeElement).toBe(first);
  });

  it.each([
    ["an inert ancestor", hideByInert],
    ["a visibility: hidden ancestor", hideByVisibility],
  ])("wraps Shift+Tab from the first control the user can reach past %s to the last", (_, hide) => {
    const { first, last, panel } = renderPanel(hide);
    first.focus();

    pressTab(panel, true);

    expect(document.activeElement).toBe(last);
  });
});

describe("focus trap edges", () => {
  it("keeps focus on the panel and swallows Tab when nothing inside it can take focus", () => {
    const panel = document.createElement("aside");
    panel.tabIndex = -1;
    document.body.append(panel);
    const event = new KeyboardEvent("keydown", { cancelable: true, key: "Tab" });

    trapTab(panel, event);

    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(panel);
  });

  it("moves Shift+Tab from the focused panel itself to its last control", () => {
    const { last, panel } = renderPanel(hideByInert);
    panel.focus();

    pressTab(panel, true);

    expect(document.activeElement).toBe(last);
  });

  it("leaves Tab to the browser between the first and last controls", () => {
    const { first, panel } = renderPanel(hideByInert);
    first.focus();
    const event = new KeyboardEvent("keydown", { cancelable: true, key: "Tab" });

    trapTab(panel, event);

    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(first);
  });

  it("focuses the first or last reachable control", () => {
    const { first, last, panel } = renderPanel(hideByVisibility);

    focusEdge(panel, true);
    expect(document.activeElement).toBe(last);

    focusEdge(panel, false);
    expect(document.activeElement).toBe(first);
  });

  it("focuses the panel when it holds no reachable control", () => {
    const panel = document.createElement("aside");
    panel.tabIndex = -1;
    document.body.append(panel);

    focusEdge(panel, false);

    expect(document.activeElement).toBe(panel);
  });
});

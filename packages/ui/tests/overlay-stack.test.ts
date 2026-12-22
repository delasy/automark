import { afterEach, describe, expect, it, vi } from "vitest";
import {
  deactivateOutside,
  hasOverlayAbove,
  isOverlaySuperseded,
  isTopmostOverlay,
  lockBodyScroll,
  registerOverlay,
  subscribeToOverlayStack,
  type OverlayKind,
} from "../src/overlay-stack.js";

interface OpenedOverlay {
  close: () => void;
  token: symbol;
}

const cleanups: Array<() => void> = [];

function open(kind: OverlayKind): OpenedOverlay {
  const token = Symbol(kind);
  const close = registerOverlay(token, kind);
  cleanups.push(close);

  return { close, token };
}

afterEach(() => {
  cleanups.splice(0).forEach((close) => close());
});

describe("isOverlaySuperseded", () => {
  it("is true for a nested overlay that closed while the one under it stays open", () => {
    const parent = open("overlay");
    const child = open("overlay");

    child.close();

    expect(isOverlaySuperseded(child.token)).toBe(true);
    expect(isOverlaySuperseded(parent.token)).toBe(false);
  });

  it("is false for overlays that close together, so the last one keeps its exit backdrop", () => {
    const parent = open("overlay");
    const child = open("overlay");

    child.close();
    parent.close();

    expect(isOverlaySuperseded(child.token)).toBe(false);
    expect(isOverlaySuperseded(parent.token)).toBe(false);
  });

  it("is false for an overlay that is still open or that leaves only a popover behind", () => {
    open("popover");
    const overlay = open("overlay");

    expect(isOverlaySuperseded(overlay.token)).toBe(false);

    overlay.close();

    expect(isOverlaySuperseded(overlay.token)).toBe(false);
  });
});

interface PortalNode {
  panel: HTMLDivElement;
  wrapper: HTMLDivElement;
}

function portal(): PortalNode {
  const wrapper = document.createElement("div");
  const panel = document.createElement("div");

  wrapper.append(panel);
  document.body.append(wrapper);

  return { panel, wrapper };
}

describe("deactivateOutside", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("keeps an exiting overlay inert when the dialog above it closes in the same commit", () => {
    const page = portal();
    const outer = portal();
    const inner = portal();
    const reactivate = deactivateOutside(inner.panel);

    outer.wrapper.setAttribute("data-overlay-exiting", "");
    reactivate();

    expect(outer.wrapper.hasAttribute("inert")).toBe(true);
    expect(page.wrapper.hasAttribute("inert")).toBe(false);
  });
});

describe("overlay stack order", () => {
  it("notifies subscribers of opens and closes until they unsubscribe", () => {
    const listener = vi.fn<() => void>();
    const unsubscribe = subscribeToOverlayStack(listener);

    const overlay = open("overlay");
    overlay.close();
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    open("popover");
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("tracks the topmost entry and whether a modal overlay sits above", () => {
    const base = open("overlay");
    const popover = open("popover");

    expect(isTopmostOverlay(popover.token)).toBe(true);
    expect(isTopmostOverlay(base.token)).toBe(false);
    expect(hasOverlayAbove(base.token)).toBe(false);

    const dialog = open("overlay");

    expect(hasOverlayAbove(base.token)).toBe(true);
    expect(hasOverlayAbove(dialog.token)).toBe(false);

    dialog.close();
    dialog.close();

    expect(isTopmostOverlay(dialog.token)).toBe(true);
    expect(hasOverlayAbove(dialog.token)).toBe(false);
    expect(isTopmostOverlay(popover.token)).toBe(true);
  });
});

describe("lockBodyScroll", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.removeAttribute("style");
  });

  it("hides overflow, pads the scrollbar gutter and restores both after the last release", () => {
    vi.stubGlobal("innerWidth", document.documentElement.clientWidth + 15);
    document.body.style.paddingRight = "4px";

    const releaseOuter = lockBodyScroll();
    const releaseInner = lockBodyScroll();

    expect(document.body.style.overflow).toBe("hidden");
    expect(document.body.style.paddingRight).toBe("15px");

    releaseInner();
    releaseInner();
    expect(document.body.style.overflow).toBe("hidden");

    releaseOuter();
    expect(document.body.style.overflow).toBe("");
    expect(document.body.style.paddingRight).toBe("4px");
  });

  it("leaves the padding alone when there is no scrollbar gutter", () => {
    vi.stubGlobal("innerWidth", document.documentElement.clientWidth);

    const release = lockBodyScroll();

    expect(document.body.style.overflow).toBe("hidden");
    expect(document.body.style.paddingRight).toBe("");

    release();
  });
});

describe("deactivateOutside siblings", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("skips already-inert, empty, live-region and non-HTML siblings and leaves them as they were", () => {
    const page = portal();
    const alreadyInert = portal();
    alreadyInert.wrapper.setAttribute("inert", "");
    const empty = document.createElement("div");
    const live = portal();
    live.wrapper.setAttribute("aria-live", "polite");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.append(document.createElementNS("http://www.w3.org/2000/svg", "circle"));
    document.body.append(empty, svg);
    const dialog = portal();

    const reactivate = deactivateOutside(dialog.panel);

    expect(page.wrapper.hasAttribute("inert")).toBe(true);
    expect(empty.hasAttribute("inert")).toBe(false);
    expect(live.wrapper.hasAttribute("inert")).toBe(false);
    expect(svg.hasAttribute("inert")).toBe(false);

    reactivate();

    expect(page.wrapper.hasAttribute("inert")).toBe(false);
    expect(alreadyInert.wrapper.hasAttribute("inert")).toBe(true);
  });

  it("deactivates the siblings of a detached panel tree up to its own root", () => {
    const tree = document.createElement("div");
    const sibling = document.createElement("p");
    sibling.textContent = "Behind";
    const panel = document.createElement("div");
    tree.append(sibling, panel);

    const reactivate = deactivateOutside(panel);

    expect(sibling.hasAttribute("inert")).toBe(true);

    reactivate();

    expect(sibling.hasAttribute("inert")).toBe(false);
  });
});

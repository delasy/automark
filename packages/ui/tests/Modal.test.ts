import { act, createElement, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Modal } from "../src/components/Modal.js";
import { UiScopeProvider } from "../src/components/UiScope.js";
import { useDismissable } from "../src/hooks/useDismissable.js";

interface MenuProbeProps {
  onDismiss: () => void;
}

interface NestedProbeProps {
  onCloseInner: () => void;
  onCloseOuter: () => void;
}

const roots: Root[] = [];

function MenuProbe({ onDismiss }: Readonly<MenuProbeProps>) {
  const menu = useRef<HTMLDivElement | null>(null);
  useDismissable(true, onDismiss, menu);

  return createElement(
    "div",
    null,
    createElement("div", { ref: menu }, createElement("button", { id: "menu-item" }, "Copy value")),
    createElement("span", { id: "elsewhere" }, "VAR_02"),
  );
}

function NestedProbe({ onCloseInner, onCloseOuter }: Readonly<NestedProbeProps>) {
  const inner = createElement(Modal, {
    children: createElement("span", { id: "inner" }, "Delete variable"),
    key: "inner",
    labelledBy: "inner",
    onClose: onCloseInner,
  });

  return createElement(Modal, {
    children: [
      createElement("span", { id: "outer", key: "title" }, "Organization settings"),
      inner,
    ],
    labelledBy: "outer",
    onClose: onCloseOuter,
  });
}

function render(element: ReturnType<typeof createElement>): void {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);
  act(() => root.render(element));
  act(() => vi.runAllTimers());
}

function byId(id: string): HTMLElement {
  const element = document.getElementById(id);

  if (element === null) {
    throw new Error(`no #${id} rendered`);
  }

  return element;
}

function backdropOf(labelId: string): HTMLElement {
  const backdrop = document.querySelector(`[aria-labelledby="${labelId}"]`)?.parentElement ?? null;

  if (backdrop === null) {
    throw new Error(`no backdrop for #${labelId}`);
  }

  return backdrop;
}

function click(element: HTMLElement): void {
  act(() => element.click());
}

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  roots.splice(0).forEach((root) => act(() => root.unmount()));
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe("Modal", () => {
  it("lets a click elsewhere in the panel dismiss an open menu inside it, and stays open itself", () => {
    const onClose = vi.fn<() => void>();
    const onDismiss = vi.fn<() => void>();
    render(createElement(Modal, { children: createElement(MenuProbe, { onDismiss }), onClose }));

    click(byId("menu-item"));
    expect(onDismiss).not.toHaveBeenCalled();

    click(byId("elsewhere"));
    expect(onDismiss).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes a nested modal on a click on its backdrop, never on one in its panel, and leaves the outer modal open", () => {
    const onCloseInner = vi.fn<() => void>();
    const onCloseOuter = vi.fn<() => void>();
    render(createElement(NestedProbe, { onCloseInner, onCloseOuter }));

    click(byId("inner"));
    expect(onCloseInner).not.toHaveBeenCalled();
    expect(onCloseOuter).not.toHaveBeenCalled();

    click(backdropOf("inner"));
    expect(onCloseInner).toHaveBeenCalledOnce();
    expect(onCloseOuter).not.toHaveBeenCalled();
  });
});

describe("Modal in a UiScope with a portal container", () => {
  function frameOnPage(): HTMLElement {
    const page = document.createElement("p");
    page.id = "page";
    page.textContent = "Your organization's workspace";

    const frame = document.createElement("div");
    const app = document.createElement("div");
    app.id = "app";
    app.textContent = "Give the organization a task";
    frame.append(app);

    document.body.append(page, frame);
    return frame;
  }

  function popup(title: string): ReturnType<typeof createElement> {
    return createElement(Modal, {
      children: createElement("span", { id: "title" }, title),
      labelledBy: "title",
      onClose: vi.fn<() => void>(),
    });
  }

  function scoped(frame: HTMLElement): ReturnType<typeof createElement> {
    return createElement(UiScopeProvider, {
      children: popup("Do this in your own organization"),
      portalContainer: frame,
    });
  }

  it("opens inside the container and blocks only the content beside it there", () => {
    const frame = frameOnPage();
    render(scoped(frame));

    expect(frame.contains(byId("title"))).toBe(true);
    expect(byId("app").hasAttribute("inert")).toBe(true);
    expect(byId("page").hasAttribute("inert")).toBe(false);
  });

  it("leaves Escape and Tab pressed on the page to the page", () => {
    const onClose = vi.fn<() => void>();
    const frame = frameOnPage();
    render(
      createElement(UiScopeProvider, {
        children: createElement(Modal, {
          children: createElement("span", { id: "title" }, "Do this in your own organization"),
          labelledBy: "title",
          onClose,
        }),
        portalContainer: frame,
      }),
    );

    const focused = document.activeElement;

    if (focused instanceof HTMLElement) {
      act(() => focused.blur());
    }

    const press = (key: string) =>
      act(() => {
        document.body.dispatchEvent(
          new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key }),
        );
      });

    press("Tab");
    expect(frame.contains(document.activeElement)).toBe(false);

    press("Escape");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("leaves the page scrollable", () => {
    render(scoped(frameOnPage()));

    expect(document.body.style.overflow).toBe("");
  });

  it("outside a scope, opens on the page body, blocks the page and locks its scroll", () => {
    const frame = frameOnPage();
    render(popup("Organization settings"));

    expect(frame.contains(byId("title"))).toBe(false);
    expect(byId("page").hasAttribute("inert")).toBe(true);
    expect(document.body.style.overflow).toBe("hidden");
  });
});

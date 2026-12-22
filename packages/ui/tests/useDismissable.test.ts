import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useDismissable } from "../src/hooks/useDismissable.js";

interface ProbeProps {
  closeOnOutsideClick?: boolean;
  escapeScopeId?: string;
  ignoreComposingEscape?: boolean;
  onDismiss: () => void;
}

const roots: Root[] = [];

function Probe({
  closeOnOutsideClick,
  escapeScopeId,
  ignoreComposingEscape,
  onDismiss,
}: Readonly<ProbeProps>) {
  const escapeScope = escapeScopeId === undefined ? null : document.getElementById(escapeScopeId);
  useDismissable(true, onDismiss, undefined, {
    closeOnOutsideClick,
    escapeScope,
    ignoreComposingEscape,
  });

  return createElement("div", null, createElement("button", { id: "inside" }, "Copy value"));
}

function renderProbe(props: ProbeProps): void {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);
  act(() => root.render(createElement(Probe, props)));
  act(() => vi.runAllTimers());
}

function renderScope(id: string): HTMLElement {
  const scope = document.createElement("div");
  scope.id = id;
  document.body.append(scope);

  return scope;
}

function pressEscape(target: EventTarget, init: KeyboardEventInit = {}): void {
  act(() => {
    target.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Escape", ...init }),
    );
  });
}

function click(id: string): void {
  const target = document.getElementById(id);

  if (target === null) {
    throw new Error(`no #${id} rendered`);
  }

  act(() => target.click());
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

describe("useDismissable", () => {
  it("dismisses on any click when given no container to keep open within", () => {
    const onDismiss = vi.fn<() => void>();
    renderProbe({ onDismiss });

    click("inside");

    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("stays open on any click but dismisses on Escape when outside-click close is off", () => {
    const onDismiss = vi.fn<() => void>();
    renderProbe({ closeOnOutsideClick: false, onDismiss });

    click("inside");
    act(() => document.body.click());
    const dismissalsAfterClicks = onDismiss.mock.calls.length;
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { cancelable: true, key: "Escape" }));
    });

    expect([dismissalsAfterClicks, onDismiss.mock.calls.length]).toEqual([0, 1]);
  });

  it("with an Escape scope, dismisses only on Escape from inside it, never from the document root", () => {
    const onDismiss = vi.fn<() => void>();
    const scope = renderScope("app-root");
    renderProbe({ closeOnOutsideClick: false, escapeScopeId: "app-root", onDismiss });

    pressEscape(document.body);
    pressEscape(document.documentElement);
    const dismissalsFromRoot = onDismiss.mock.calls.length;
    pressEscape(scope);

    expect([dismissalsFromRoot, onDismiss.mock.calls.length]).toEqual([0, 1]);
  });

  it("dismisses on Escape from the document root when no Escape scope is given", () => {
    const onDismiss = vi.fn<() => void>();
    renderProbe({ closeOnOutsideClick: false, onDismiss });

    pressEscape(document.body);

    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("ignores an Escape that ends an IME composition only when asked to", () => {
    const ignoring = vi.fn<() => void>();
    const closing = vi.fn<() => void>();
    renderProbe({ closeOnOutsideClick: false, ignoreComposingEscape: true, onDismiss: ignoring });
    pressEscape(document.body, { isComposing: true });
    roots.splice(0).forEach((root) => act(() => root.unmount()));
    renderProbe({ closeOnOutsideClick: false, onDismiss: closing });
    pressEscape(document.body, { isComposing: true });

    expect([ignoring.mock.calls.length, closing.mock.calls.length]).toEqual([0, 1]);
  });
});

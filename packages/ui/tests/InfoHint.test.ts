import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InfoHint, type InfoHintProps } from "../src/components/InfoHint.js";
import { Input } from "../src/components/Input.js";
import { LabeledField } from "../src/components/LabeledField.js";

const HELP = "If a detail is unknown, the email has no subject.";
const HOVER_DELAY_MS = 300;

const roots: Root[] = [];

type HintOptions = Partial<Pick<InfoHintProps, "tone">> & { isOff?: boolean };

function render(node: ReactNode): void {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);
  act(() => root.render(node));
}

function renderField({ isOff = false, tone }: HintOptions = {}): void {
  const hint = createElement(InfoHint, { about: "Email subject", children: HELP, tone });

  render(
    createElement(
      "fieldset",
      { disabled: isOff },
      createElement(LabeledField, {
        children: createElement(Input, { id: "subject" }),
        htmlFor: "subject",
        info: hint,
        label: "Email subject",
        required: true,
      }),
    ),
  );
}

function trigger(name = "About Email subject"): HTMLElement {
  const found = document.querySelector<HTMLElement>(`[role="button"][aria-label="${name}"]`);

  if (found === null) {
    throw new Error(`No button "${name}"`);
  }

  return found;
}

function popup(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="dialog"]');
}

async function settle(ms = 50): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function press(key: string): Promise<void> {
  act(() => {
    const target = document.activeElement ?? document.body;
    target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key }));
    target.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, cancelable: true, key }));
  });
  await settle();
}

async function tap(target: HTMLElement): Promise<void> {
  act(() => {
    for (const type of ["pointerdown", "pointerup"]) {
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "touch" }));
    }

    target.click();
  });
  await settle();
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
});

afterEach(() => {
  roots.splice(0).forEach((root) => act(() => root.unmount()));
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("InfoHint", () => {
  it("opens on a tap without focusing its field, whose name stays the label alone", async () => {
    renderField();
    const field = document.querySelector("input");

    await tap(trigger());

    expect(popup()?.textContent).toBe(HELP);
    expect(document.activeElement).not.toBe(field);
    expect(trigger().closest("label")).toBeNull();
    expect(field?.labels?.[0]?.textContent).toBe("Email subject");
  });

  it.each(["Enter", " "])("opens with the key %j and closes on Escape", async (key) => {
    renderField();
    act(() => trigger().focus());

    await press(key);
    expect(popup()?.textContent).toBe(HELP);
    await press("Escape");

    expect(popup()).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it("opens under a mouse that rests on it", async () => {
    renderField();
    const button = trigger();

    act(() => {
      button.dispatchEvent(
        new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }),
      );
      button.dispatchEvent(new MouseEvent("mouseenter"));
      button.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
    });
    await settle(HOVER_DELAY_MS + 50);

    expect(popup()?.textContent).toBe(HELP);
  });

  it("still explains a field that is off", async () => {
    renderField({ isOff: true });

    await tap(trigger());

    expect(popup()?.textContent).toBe(HELP);
  });

  it("says when it needs attention", () => {
    renderField({ tone: "attention" });

    expect(trigger("About Email subject, needs attention")).toBeDefined();
  });
});

import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

const mounted = new Set<Root>();

export function mount(node: ReactNode): HTMLElement {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  mounted.add(root);
  act(() => root.render(node));

  return container;
}

export function unmountAll(): void {
  for (const root of mounted) {
    act(() => root.unmount());
  }

  mounted.clear();
  document.body.replaceChildren();
}

export function buttonNamed(name: string): HTMLButtonElement {
  const found = [...document.querySelectorAll("button")].find(
    (button) => (button.getAttribute("aria-label") ?? button.textContent) === name,
  );

  if (found === undefined) {
    throw new Error(`No button "${name}"`);
  }

  return found;
}

export function inputNamed(name: string): HTMLInputElement {
  const found = document.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`);

  if (found === null) {
    throw new Error(`No input "${name}"`);
  }

  return found;
}

export function click(button: HTMLButtonElement): void {
  act(() => {
    button.focus();
    button.click();
  });
}

export function pressPointer(target: HTMLElement, button = 0): void {
  act(() => {
    target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button }));
    target.focus();
  });
}

export function endPointer(target: HTMLElement, type: "mouseup" | "pointercancel"): void {
  act(() => {
    target.dispatchEvent(new Event(type, { bubbles: true }));
  });
}

export function afterTimers(): Promise<void> {
  return act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
}

export function typeInto(input: HTMLInputElement | HTMLTextAreaElement, text: string): void {
  const { prototype } =
    input instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;

  act(() => {
    input.focus();
    Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

export function press(key: string): void {
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key }),
    );
  });
}

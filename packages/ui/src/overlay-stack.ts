"use client";

export type OverlayKind = "overlay" | "popover";

interface OverlayEntry {
  kind: OverlayKind;
  token: symbol;
}

const stack: OverlayEntry[] = [];
const listeners = new Set<() => void>();

let scrollLockCount = 0;
let restoreBodyOverflow = "";
let restoreBodyPaddingRight = "";

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeToOverlayStack(listener: () => void): () => void {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function registerOverlay(token: symbol, kind: OverlayKind): () => void {
  stack.push({ kind, token });
  notify();

  return () => {
    const index = stack.findIndex((entry) => entry.token === token);

    if (index !== -1) {
      stack.splice(index, 1);
    }

    notify();
  };
}

export function isTopmostOverlay(token: symbol): boolean {
  const index = stack.findIndex((entry) => entry.token === token);
  return index === -1 || index === stack.length - 1;
}

export function hasOverlayAbove(token: symbol): boolean {
  const index = stack.findIndex((entry) => entry.token === token);
  return index !== -1 && stack.slice(index + 1).some((entry) => entry.kind === "overlay");
}

export function isOverlaySuperseded(token: symbol): boolean {
  return (
    !stack.some((entry) => entry.token === token) && stack.some((entry) => entry.kind === "overlay")
  );
}

export function lockBodyScroll(): () => void {
  const { body, documentElement } = document;

  if (scrollLockCount === 0) {
    const gutter = window.innerWidth - documentElement.clientWidth;

    restoreBodyOverflow = body.style.overflow;
    restoreBodyPaddingRight = body.style.paddingRight;
    body.style.overflow = "hidden";

    if (gutter > 0) {
      body.style.paddingRight = `${gutter}px`;
    }
  }

  scrollLockCount += 1;
  let released = false;

  return () => {
    if (released) {
      return;
    }

    released = true;
    scrollLockCount -= 1;

    if (scrollLockCount === 0) {
      body.style.overflow = restoreBodyOverflow;
      body.style.paddingRight = restoreBodyPaddingRight;
    }
  };
}

function isInertable(element: Element): element is HTMLElement {
  if (!(element instanceof HTMLElement) || element.hasAttribute("inert")) {
    return false;
  }

  return element.childNodes.length !== 0 && !element.hasAttribute("aria-live");
}

export function deactivateOutside(
  panel: HTMLElement,
  root: HTMLElement = document.body,
): () => void {
  const deactivated: HTMLElement[] = [];
  let node: HTMLElement | null = panel;

  while (node !== null && node !== root) {
    const parent: HTMLElement | null = node.parentElement;

    if (parent === null) {
      break;
    }

    for (const sibling of Array.from(parent.children)) {
      if (sibling !== node && isInertable(sibling)) {
        sibling.setAttribute("inert", "");
        deactivated.push(sibling);
      }
    }

    node = parent;
  }

  return () => {
    for (const element of deactivated) {
      if (!element.hasAttribute("data-overlay-exiting")) {
        element.removeAttribute("inert");
      }
    }
  };
}

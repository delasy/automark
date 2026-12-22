"use client";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

function focusableWithin(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) =>
      element.closest("[inert]") === null &&
      element.getClientRects().length > 0 &&
      element.checkVisibility({ visibilityProperty: true }),
  );
}

export function focusEdge(panel: HTMLElement, last: boolean): void {
  const candidates = focusableWithin(panel);
  const target = last ? candidates.at(-1) : candidates.at(0);

  if (target === undefined) {
    panel.focus({ preventScroll: true });
    return;
  }

  target.focus();
}

export function trapTab(panel: HTMLElement, event: KeyboardEvent): void {
  const candidates = focusableWithin(panel);
  const first = candidates.at(0);
  const last = candidates.at(-1);

  if (first === undefined || last === undefined) {
    event.preventDefault();
    panel.focus({ preventScroll: true });
    return;
  }

  const active = document.activeElement;

  if (event.shiftKey && (active === first || active === panel)) {
    event.preventDefault();
    last.focus();
    return;
  }

  if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

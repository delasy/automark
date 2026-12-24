"use client";

import type { ComponentPropsWithoutRef, MouseEvent } from "react";

type JumpNavProps = Omit<ComponentPropsWithoutRef<"nav">, "onClick">;

/** Next's link scrolls to a `#` target but leaves focus behind, so Tab would go on from the link. */
function focusJumpTarget(event: MouseEvent<HTMLElement>): void {
  const link = event.target instanceof Element ? event.target.closest("a") : null;

  // Next prevents the default only for a jump it makes itself, not for one that opens a new tab.
  if (link === null || !event.defaultPrevented) {
    return;
  }

  document.getElementById(link.hash.slice(1))?.focus({ preventScroll: true });
}

export function JumpNav(props: Readonly<JumpNavProps>) {
  return <nav {...props} onClick={focusJumpTarget} />;
}

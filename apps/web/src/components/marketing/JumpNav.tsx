"use client";

import type { ComponentPropsWithoutRef, MouseEvent } from "react";

type JumpNavProps = Omit<ComponentPropsWithoutRef<"nav">, "onClick">;

function focusJumpTarget(event: MouseEvent<HTMLElement>): void {
  const link = event.target instanceof Element ? event.target.closest("a") : null;

  if (link === null || !event.defaultPrevented) {
    return;
  }

  document.getElementById(link.hash.slice(1))?.focus({ preventScroll: true });
}

export function JumpNav(props: Readonly<JumpNavProps>) {
  return <nav {...props} onClick={focusJumpTarget} />;
}

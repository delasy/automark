import type { KeyboardEvent } from "react";

export function enterAdvances(advance: () => void) {
  return (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Enter") {
      return;
    }

    const target = event.target;

    if (target instanceof HTMLInputElement && target.type !== "checkbox") {
      event.preventDefault();
      advance();
    }
  };
}

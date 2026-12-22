import type { Ref } from "react";

export function assignRef<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (typeof ref === "function") {
    ref(value);
    return;
  }

  if (ref !== null && ref !== undefined) {
    ref.current = value;
  }
}

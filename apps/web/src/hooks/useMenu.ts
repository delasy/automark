import { useDismissable } from "@huglead/ui";
import { useCallback, useRef, useState } from "react";

/** True unless the reader closed the menu by going to another control. */
function shouldReturnFocus(container: HTMLElement | null): boolean {
  const focused = document.activeElement;

  return (
    !(focused instanceof HTMLElement) ||
    focused.tabIndex < 0 ||
    container?.contains(focused) === true
  );
}

/** A button and its panel: closes on Escape or a tap outside, and gives focus back to the button. */
export function useMenu<TButton extends HTMLElement>() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<TButton>(null);

  const close = useCallback(() => {
    if (shouldReturnFocus(containerRef.current)) {
      buttonRef.current?.focus({ preventScroll: true });
    }

    setOpen(false);
  }, []);

  useDismissable(open, close, containerRef);

  return { buttonRef, close, containerRef, open, setOpen };
}

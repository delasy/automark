"use client";

import { useEffect, useEffectEvent, useRef } from "react";

const PRIMARY_BUTTON = 0;

export function useAfterPress(run: () => void): () => void {
  const isPressed = useRef(false);
  const isWaiting = useRef(false);
  const runLatest = useEffectEvent(run);

  useEffect(() => {
    let afterClick: ReturnType<typeof setTimeout> | undefined;

    const handlePress = (event: MouseEvent) => {
      isPressed.current = event.button === PRIMARY_BUTTON;
    };

    const handlePressEnd = () => {
      isPressed.current = false;

      if (isWaiting.current) {
        isWaiting.current = false;
        clearTimeout(afterClick);
        afterClick = setTimeout(() => runLatest());
      }
    };

    window.addEventListener("mousedown", handlePress, true);
    window.addEventListener("mouseup", handlePressEnd, true);
    window.addEventListener("pointercancel", handlePressEnd, true);
    window.addEventListener("dragend", handlePressEnd, true);
    window.addEventListener("blur", handlePressEnd);

    return () => {
      clearTimeout(afterClick);
      window.removeEventListener("mousedown", handlePress, true);
      window.removeEventListener("mouseup", handlePressEnd, true);
      window.removeEventListener("pointercancel", handlePressEnd, true);
      window.removeEventListener("dragend", handlePressEnd, true);
      window.removeEventListener("blur", handlePressEnd);
    };
  }, []);

  return () => {
    if (isPressed.current) {
      isWaiting.current = true;
    } else {
      run();
    }
  };
}

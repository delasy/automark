"use client";

import { useImperativeHandle, useRef, type Ref } from "react";
import {
  useTurnstile,
  type TurnstileFailure,
  type TurnstileHandle,
} from "../../hooks/useTurnstile";

interface TurnstileWidgetProps {
  onError: (failure: TurnstileFailure) => void;
  onToken: (token: string) => void;
  ref?: Ref<TurnstileHandle>;
}

export function TurnstileWidget({ onError, onToken, ref }: Readonly<TurnstileWidgetProps>) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const { reset } = useTurnstile({
    containerRef,
    enabled: true,
    onError,
    onToken,
  });

  useImperativeHandle(ref, () => ({ reset }), [reset]);

  return (
    <div className="@container">
      <div
        className="min-h-turnstile leading-0 @max-turnstile:min-h-turnstile-compact"
        ref={containerRef}
      />
    </div>
  );
}

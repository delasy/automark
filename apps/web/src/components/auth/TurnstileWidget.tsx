"use client";

import { useRef } from "react";
import { useTurnstile } from "../../hooks/useTurnstile";

interface TurnstileWidgetProps {
  onError: () => void;
  onToken: (token: string) => void;
}

export function TurnstileWidget({ onError, onToken }: Readonly<TurnstileWidgetProps>) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useTurnstile({
    containerRef,
    enabled: true,
    onError,
    onToken,
  });

  return (
    <div className="@container">
      <div
        className="min-h-turnstile leading-0 @max-turnstile:min-h-turnstile-compact"
        ref={containerRef}
      />
    </div>
  );
}

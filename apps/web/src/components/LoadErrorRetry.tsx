"use client";

import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { Button, Text } from "@huglead/ui";

interface LoadErrorRetryProps {
  message: string;
  onRetry: () => void;
  retrying: boolean;
}

export function LoadErrorRetry({ message, onRetry, retrying }: Readonly<LoadErrorRetryProps>) {
  return (
    <div
      className="flex items-center gap-2.75 rounded-note bg-bg-elevated px-3.5 py-3"
      role="alert"
    >
      <ExclamationTriangleIcon className="size-4.75 shrink-0 text-fg-muted" />
      <Text className="min-w-0 flex-1 text-pretty text-fg-soft">{message}</Text>
      <Button
        color="neutral"
        onClick={onRetry}
        size="sm"
        status={retrying ? "pending" : "idle"}
        variant="outline"
      >
        {retrying ? "Retrying…" : "Retry"}
      </Button>
    </div>
  );
}

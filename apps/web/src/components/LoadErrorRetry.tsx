"use client";

import { Button, Text } from "@huglead/ui";

interface LoadErrorRetryProps {
  message: string;
  onRetry: () => void;
  retrying: boolean;
}

export function LoadErrorRetry({ message, onRetry, retrying }: Readonly<LoadErrorRetryProps>) {
  return (
    <div
      className="flex items-center justify-between gap-3 rounded-card px-3.5 py-3 inset-ring inset-ring-border"
      role="alert"
    >
      <Text className="text-fg-muted">{message}</Text>
      <Button
        color="neutral"
        onClick={onRetry}
        size="sm"
        status={retrying ? "pending" : "idle"}
        variant="outline"
      >
        {retrying ? "Trying…" : "Try again"}
      </Button>
    </div>
  );
}

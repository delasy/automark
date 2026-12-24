"use client";

import { Button } from "@huglead/ui";
import { LoadErrorNote } from "./LoadErrorNote";

interface LoadErrorRetryProps {
  message: string;
  onRetry: () => void;
}

export function LoadErrorRetry({ message, onRetry }: Readonly<LoadErrorRetryProps>) {
  return (
    <LoadErrorNote
      action={
        <Button color="neutral" onClick={onRetry} size="sm" variant="outline">
          Try again
        </Button>
      }
    >
      {message}
    </LoadErrorNote>
  );
}

"use client";

import { useEffect, useState } from "react";

function msUntilDeadline(at: string, offsetMs: number): number {
  const remaining = Date.parse(at) + offsetMs - Date.now();

  return Number.isNaN(remaining) ? 0 : Math.max(0, remaining);
}

export function useBeforeDeadline(at: string | null, offsetMs = 0): boolean {
  const [passedAt, setPassedAt] = useState<string | null>(null);

  useEffect(() => {
    if (at === null) {
      return undefined;
    }

    const timer = setTimeout(() => setPassedAt(at), msUntilDeadline(at, offsetMs));
    return () => clearTimeout(timer);
  }, [at, offsetMs]);

  return at !== null && passedAt !== at;
}

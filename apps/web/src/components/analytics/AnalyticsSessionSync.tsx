"use client";

import { useEffect } from "react";
import { useVisitorSession } from "../../hooks/useVisitorSession";
import { syncAnalyticsSessionUser } from "../../lib/analytics";

export function AnalyticsSessionSync() {
  const { userId } = useVisitorSession();

  useEffect(() => {
    if (userId !== undefined) {
      syncAnalyticsSessionUser(userId);
    }
  }, [userId]);

  return null;
}

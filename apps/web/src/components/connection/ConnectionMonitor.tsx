"use client";

import { useEffect } from "react";
import { startConnectionMonitor } from "../../lib/connection-monitor";

export function ConnectionMonitor() {
  useEffect(() => startConnectionMonitor(), []);

  return null;
}

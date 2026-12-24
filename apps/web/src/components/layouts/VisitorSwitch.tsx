"use client";

import type { ReactNode } from "react";
import { useVisitorSession } from "../../hooks/useVisitorSession";

interface VisitorSwitchProps {
  signedIn: ReactNode;
  signedOut: ReactNode;
}

export function VisitorSwitch({ signedIn, signedOut }: Readonly<VisitorSwitchProps>) {
  const { isAuthenticated } = useVisitorSession();

  return isAuthenticated ? signedIn : signedOut;
}

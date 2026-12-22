"use client";

import { Button } from "@automark/ui";
import type { ReactNode } from "react";
import { useConsent } from "./ConsentProvider";

interface CookieSettingsLinkProps {
  children: ReactNode;
  className?: string;
}

export function CookieSettingsLink({ children, className }: Readonly<CookieSettingsLinkProps>) {
  const { openPreferences } = useConsent();

  return (
    <Button className={className} color="neutral" onClick={openPreferences} variant="bare">
      {children}
    </Button>
  );
}

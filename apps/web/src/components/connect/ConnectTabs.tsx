"use client";

import { Tabs } from "@huglead/ui";
import type { ReactNode } from "react";
import { useUrlHash } from "../../hooks/useUrlHash";

interface ConnectTabsProps {
  children: ReactNode;
  className?: string;
  defaultId: string;
  ids: readonly string[];
}

export function ConnectTabs({ children, className, defaultId, ids }: Readonly<ConnectTabsProps>) {
  const { hash, replaceHash } = useUrlHash();

  return (
    <Tabs
      className={className}
      onValueChange={replaceHash}
      value={ids.includes(hash) ? hash : defaultId}
      variant="tile"
    >
      {children}
    </Tabs>
  );
}

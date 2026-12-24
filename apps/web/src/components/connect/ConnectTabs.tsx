"use client";

import { Tabs } from "@huglead/ui";
import { useState, type ReactNode } from "react";
import { useUrlHash } from "../../hooks/useUrlHash";

interface ConnectTabsProps {
  children: ReactNode;
  className?: string;
  defaultId: string;
  ids: readonly string[];
}

export function ConnectTabs({ children, className, defaultId, ids }: Readonly<ConnectTabsProps>) {
  const { hash, replaceHash } = useUrlHash();
  const [openId, setOpenId] = useState(defaultId);
  const requestedId = hash === "" ? defaultId : hash;

  if (requestedId !== openId && ids.includes(requestedId)) {
    setOpenId(requestedId);
  }

  return (
    <Tabs className={className} onValueChange={replaceHash} value={openId} variant="tile">
      {children}
    </Tabs>
  );
}

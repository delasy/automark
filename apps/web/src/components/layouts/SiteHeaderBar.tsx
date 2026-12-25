"use client";

import { cn } from "@huglead/ui";
import type { ReactNode } from "react";
import { useScrolledPast } from "../../hooks/useScrolledPast";

interface SiteHeaderBarProps {
  children: ReactNode;
}

export function SiteHeaderBar({ children }: Readonly<SiteHeaderBarProps>) {
  const scrolled = useScrolledPast(0);

  return (
    <header
      className={cn(
        "sticky top-0 z-40 h-16 transition-colors duration-150 ease-quick sm:h-site-header",
        scrolled
          ? cn(
              "bg-sky-mid/90 backdrop-blur-md",
              "[@media(prefers-reduced-transparency:reduce)]:bg-sky-mid",
              "[@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none",
            )
          : "",
      )}
    >
      {children}
    </header>
  );
}

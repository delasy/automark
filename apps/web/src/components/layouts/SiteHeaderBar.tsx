"use client";

import { cn } from "@huglead/ui";
import { type ReactNode, useSyncExternalStore } from "react";

interface SiteHeaderBarProps {
  children: ReactNode;
}

function subscribeToScroll(onChange: () => void): () => void {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
}

function isScrolled(): boolean {
  return window.scrollY > 0;
}

function isScrolledOnServer(): boolean {
  return false;
}

export function SiteHeaderBar({ children }: Readonly<SiteHeaderBarProps>) {
  const scrolled = useSyncExternalStore(subscribeToScroll, isScrolled, isScrolledOnServer);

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

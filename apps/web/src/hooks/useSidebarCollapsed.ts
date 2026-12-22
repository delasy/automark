"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { SIDEBAR_COLLAPSED_ATTRIBUTE } from "../lib/sidebar-collapsed";
import { safeGetItem, safeSetItem } from "../lib/storage";
import { storageKeys } from "../lib/storage-keys";
import { useGlobalToggleHotkey, type Hotkey } from "./useGlobalToggleHotkey";
import { useHotkeyLabel } from "./useHotkeyLabel";

const DESKTOP_QUERY = "(min-width: 64rem)";

export interface UseSidebarCollapsed {
  closeMobile: () => void;
  collapsed: boolean;
  expanded: boolean;
  mobileOpen: boolean;
  toggle: () => void;
  toggleShortcut: string | undefined;
}

type Listener = () => void;

const SIDEBAR_HOTKEY: Hotkey = { key: "b" };

const listeners = new Set<Listener>();
let collapsed: boolean | null = null;

function subscribe(listener: Listener): () => void {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): boolean {
  if (collapsed === null) {
    collapsed = safeGetItem(storageKeys.sidebarCollapsed) === "true";
  }

  return collapsed;
}

function getServerSnapshot(): boolean {
  return false;
}

function setCollapsed(next: boolean): void {
  collapsed = next;
  safeSetItem(storageKeys.sidebarCollapsed, next ? "true" : "false");
  listeners.forEach((l) => l());
}

function subscribeDesktop(listener: Listener): () => void {
  const media = window.matchMedia(DESKTOP_QUERY);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

function getDesktopSnapshot(): boolean {
  return window.matchMedia(DESKTOP_QUERY).matches;
}

function getDesktopServerSnapshot(): boolean {
  return true;
}

export function useSidebarCollapsed(): UseSidebarCollapsed {
  const docked = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const toggleShortcut = useHotkeyLabel(SIDEBAR_HOTKEY);

  useEffect(() => {
    document.documentElement.toggleAttribute(SIDEBAR_COLLAPSED_ATTRIBUTE, docked);
  }, [docked]);

  const isDesktop = useSyncExternalStore(
    subscribeDesktop,
    getDesktopSnapshot,
    getDesktopServerSnapshot,
  );

  const pathname = usePathname();
  const [openedOn, setOpenedOn] = useState(pathname);
  const [mobileOpen, setMobileOpen] = useState(false);

  if (mobileOpen && (isDesktop || pathname !== openedOn)) {
    setMobileOpen(false);
  }

  if (pathname !== openedOn) {
    setOpenedOn(pathname);
  }

  const closeMobile = useCallback(() => setMobileOpen(false), []);

  const toggle = useCallback(() => {
    if (getDesktopSnapshot()) {
      setCollapsed(!getSnapshot());
      return;
    }

    setMobileOpen((previous) => !previous);
  }, []);

  useGlobalToggleHotkey(SIDEBAR_HOTKEY, toggle);

  const overlayOpen = mobileOpen && !isDesktop;

  return {
    closeMobile,
    collapsed: docked,
    expanded: isDesktop ? !docked : overlayOpen,
    mobileOpen: overlayOpen,
    toggle,
    toggleShortcut,
  };
}

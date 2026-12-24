"use client";

import { time } from "@huglead/shared/constants";
import { prefersReducedMotion } from "@huglead/ui";
import {
  createRef,
  useEffect,
  useLayoutEffect,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";
import type { SidebarView } from "./sidebar-view";

export type SidebarViewPosition = "center" | "left" | "right";

type SidebarViewPanes = Readonly<Record<SidebarView, RefObject<HTMLDivElement | null>>>;

interface ViewMotion {
  from: SidebarView;
  phase: "before" | "after";
}

export interface SidebarViewMotion {
  isPainted: (kind: SidebarView) => boolean;
  isShown: (kind: SidebarView) => boolean;
  onBlurCapture: (event: FocusEvent<HTMLElement>) => void;
  onKeyDownCapture: (event: KeyboardEvent<HTMLElement>) => void;
  onPointerDownCapture: () => void;
  panes: SidebarViewPanes;
  positionOf: (kind: SidebarView) => SidebarViewPosition;
  sliding: boolean;
}

interface HandoffAcrossSidebarMounts {
  keyboardActivation: boolean;
  lastShownView: SidebarView | null;
  lastUnmountedAt: number | null;
  mountedSidebars: number;
}

const HANDOFF_MS = time.ONE_SECOND;
const SETTLE_MS = time.THREE_TENTHS_SECOND;

const FIRST_CONTROL_SELECTOR = "a[href], button:not(:disabled)";

const handoffAcrossSidebarMounts: HandoffAcrossSidebarMounts = {
  keyboardActivation: false,
  lastShownView: null,
  lastUnmountedAt: null,
  mountedSidebars: 0,
};

function restPosition(kind: SidebarView): SidebarViewPosition {
  return kind === "main" ? "left" : "right";
}

function handedOffMotion(view: SidebarView): ViewMotion | null {
  const { lastUnmountedAt, mountedSidebars, lastShownView } = handoffAcrossSidebarMounts;

  if (lastShownView === null || lastShownView === view) {
    return null;
  }

  const unmountedRecently =
    lastUnmountedAt !== null && performance.now() - lastUnmountedAt <= HANDOFF_MS;

  if (mountedSidebars === 0 && !unmountedRecently) {
    return null;
  }

  return { from: lastShownView, phase: prefersReducedMotion() ? "after" : "before" };
}

function focusFirstControl(pane: HTMLElement | null): void {
  pane?.querySelector<HTMLElement>(FIRST_CONTROL_SELECTOR)?.focus({ preventScroll: true });
}

function noteKeyDown(event: KeyboardEvent<HTMLElement>): void {
  if (event.key === "Enter" || event.key === " ") {
    handoffAcrossSidebarMounts.keyboardActivation = true;
  }
}

function notePointerDown(): void {
  handoffAcrossSidebarMounts.keyboardActivation = false;
}

function noteBlur(event: FocusEvent<HTMLElement>): void {
  if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) {
    handoffAcrossSidebarMounts.keyboardActivation = false;
  }
}

export function useSidebarViewMotion(view: SidebarView): SidebarViewMotion {
  const [panes] = useState<SidebarViewPanes>(() => ({
    account: createRef<HTMLDivElement>(),
    main: createRef<HTMLDivElement>(),
    team: createRef<HTMLDivElement>(),
  }));
  const [motion, setMotion] = useState<ViewMotion | null>(() => handedOffMotion(view));
  const [renderedView, setRenderedView] = useState(view);

  if (renderedView !== view) {
    setRenderedView(view);
    setMotion({ from: renderedView, phase: "after" });
  }

  useLayoutEffect(() => {
    handoffAcrossSidebarMounts.lastShownView = view;
  }, [view]);

  useLayoutEffect(() => {
    handoffAcrossSidebarMounts.mountedSidebars += 1;

    return () => {
      handoffAcrossSidebarMounts.mountedSidebars -= 1;
      handoffAcrossSidebarMounts.lastUnmountedAt = performance.now();
    };
  }, []);

  useEffect(() => {
    if (motion?.phase !== "before") {
      return;
    }

    const { from } = motion;
    const frame = window.requestAnimationFrame(() => {
      panes[from].current?.getBoundingClientRect();
      setMotion({ from, phase: "after" });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [motion, panes]);

  useEffect(() => {
    if (motion?.phase !== "after") {
      return;
    }

    const timer = window.setTimeout(() => setMotion(null), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [motion]);

  useEffect(() => {
    if (motion?.phase !== "after") {
      return;
    }

    const keyboard = handoffAcrossSidebarMounts.keyboardActivation;
    handoffAcrossSidebarMounts.keyboardActivation = false;

    if (keyboard) {
      focusFirstControl(panes[view].current);
    }
  }, [motion, panes, view]);

  const positionOf = (kind: SidebarView): SidebarViewPosition => {
    if (motion?.phase === "before") {
      return kind === motion.from ? "center" : restPosition(kind);
    }

    if (kind === view) {
      return "center";
    }

    if (motion !== null && kind === motion.from) {
      return view === "main" ? "right" : "left";
    }

    return restPosition(kind);
  };

  const isPainted = (kind: SidebarView): boolean =>
    positionOf(kind) === "center" || (motion !== null && kind === motion.from);

  return {
    isPainted,
    isShown: (kind) => kind === view && motion?.phase !== "before",
    onBlurCapture: noteBlur,
    onKeyDownCapture: noteKeyDown,
    onPointerDownCapture: notePointerDown,
    panes,
    positionOf,
    sliding: motion !== null,
  };
}

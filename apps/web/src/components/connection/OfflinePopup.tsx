"use client";

import { time } from "@automark/shared/constants";
import { cn, prefersReducedMotion } from "@automark/ui";
import { SignalSlashIcon } from "@heroicons/react/24/outline";
import {
  type CSSProperties,
  type TransitionEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { useStore } from "zustand";
import { connectionMonitorStore, isConnectionMonitorRunning } from "../../lib/connection-monitor";
import {
  MOBILE_VIEWPORT_OFFSET_PX,
  TOAST_WIDTH_PX,
  toastContentClassName,
  toastDescriptionClassName,
  toastIconClassName,
  toastSurfaceClassName,
  toastTitleClassName,
  VIEWPORT_OFFSET_PX,
} from "../toast-styles.constant";

const OFFLINE_TITLE = "You're offline";
const OFFLINE_DESCRIPTION = "Changes won't be saved until your connection is back.";
const RECONNECTING_DESCRIPTION = "Reconnecting…";
const BACK_ONLINE = "Back online";

const EXIT_MS = 260;
const EXIT_FALLBACK_MS = EXIT_MS + 100;
const RECONNECTING_MIN_MS = time.ONE_SECOND;

type PopupGeometryVar = "--popup-inset" | "--popup-top" | "--popup-top-mobile" | "--popup-width";

type PopupGeometryStyle = CSSProperties & Record<PopupGeometryVar, string>;

const POPUP_SIDE_GEOMETRY = {
  "--popup-inset": `${MOBILE_VIEWPORT_OFFSET_PX}px`,
  "--popup-width": `${TOAST_WIDTH_PX}px`,
};

const VIEWPORT_TOP_STYLE: PopupGeometryStyle = {
  ...POPUP_SIDE_GEOMETRY,
  "--popup-top": `${VIEWPORT_OFFSET_PX}px`,
  "--popup-top-mobile": `${MOBILE_VIEWPORT_OFFSET_PX}px`,
};

interface PopupEpisode {
  episode: number;
  offline: boolean;
  rendered: boolean;
}

interface OfflinePopupProps {
  onHeightChange: (height: number) => void;
}

interface OfflinePopupCardProps {
  closing: boolean;
  onExited: () => void;
  onHeightChange: (height: number) => void;
}

function useHeldTrue(active: boolean, holdMs: number): boolean {
  const [held, setHeld] = useState(false);
  const [previous, setPrevious] = useState(active);

  if (active !== previous) {
    setPrevious(active);

    if (!active) {
      setHeld(true);
    }
  }

  useEffect(() => {
    if (!held) {
      return undefined;
    }

    const timer = setTimeout(() => setHeld(false), holdMs);
    return () => clearTimeout(timer);
  }, [held, holdMs]);

  return active || held;
}

function useHasChanged(value: boolean): boolean {
  const [initial] = useState(value);
  const [changed, setChanged] = useState(false);

  if (!changed && value !== initial) {
    setChanged(true);
  }

  return changed;
}

function descriptionLineClassName(shown: boolean, swapped: boolean): string {
  if (!swapped) {
    return cn("col-start-1 row-start-1", shown ? null : "invisible");
  }

  return cn(
    "col-start-1 row-start-1",
    shown ? "animate-swap-in" : "animate-swap-out motion-reduce:invisible",
  );
}

function useBackOnlineToast(): void {
  useEffect(
    () =>
      connectionMonitorStore.subscribe((state, previous) => {
        if (
          previous.status === "offline" &&
          state.status === "online" &&
          isConnectionMonitorRunning()
        ) {
          toast.success(BACK_ONLINE);
        }
      }),
    [],
  );
}

function OfflinePopupCard({ closing, onExited, onHeightChange }: Readonly<OfflinePopupCardProps>) {
  const cardRef = useRef<HTMLDivElement>(null);
  const probing = useStore(connectionMonitorStore, (state) => state.probing);
  const reconnecting = useHeldTrue(probing, RECONNECTING_MIN_MS);
  const swapped = useHasChanged(reconnecting);

  useLayoutEffect(() => {
    const card = cardRef.current;

    if (card === null) {
      return undefined;
    }

    const publishHeight = () => onHeightChange(card.offsetHeight);

    publishHeight();

    const observer = new ResizeObserver(publishHeight);
    observer.observe(card);

    return () => {
      observer.disconnect();
      onHeightChange(0);
    };
  }, [onHeightChange]);

  useEffect(() => {
    if (!closing) {
      return undefined;
    }

    if (prefersReducedMotion()) {
      onExited();
      return undefined;
    }

    const fallback = setTimeout(onExited, EXIT_FALLBACK_MS);
    return () => clearTimeout(fallback);
  }, [closing, onExited]);

  const handleTransitionEnd = (event: TransitionEvent<HTMLDivElement>) => {
    if (closing && event.target === event.currentTarget && event.propertyName === "opacity") {
      onExited();
    }
  };

  return (
    <div
      className={cn(
        "pointer-events-none fixed inset-x-(--popup-inset) z-400 flex justify-center",
        "top-(--popup-top-mobile) min-[601px]:top-(--popup-top)",
      )}
      style={VIEWPORT_TOP_STYLE}
    >
      <div
        className={cn(
          toastSurfaceClassName,
          "pointer-events-auto max-w-(--popup-width)",
          "transition-[translate,opacity] duration-340 ease-arrival",
          "starting:-translate-y-full starting:opacity-0",
          "data-closing:-translate-y-full data-closing:opacity-0",
          "data-closing:duration-260 data-closing:ease-quick motion-reduce:transition-none",
        )}
        data-closing={closing ? "" : undefined}
        onTransitionEnd={handleTransitionEnd}
        ref={cardRef}
      >
        <span className={toastIconClassName}>
          <SignalSlashIcon aria-hidden="true" className="size-4 text-warning-ink" />
        </span>
        <div className={toastContentClassName}>
          <p className={toastTitleClassName} role="alert">
            {OFFLINE_TITLE}
            <span className="sr-only"> {OFFLINE_DESCRIPTION}</span>
          </p>
          <p aria-hidden="true" className={cn(toastDescriptionClassName, "grid")}>
            <span className={descriptionLineClassName(!reconnecting, swapped)} inert={reconnecting}>
              {OFFLINE_DESCRIPTION}
            </span>
            <span className={descriptionLineClassName(reconnecting, swapped)} inert={!reconnecting}>
              {RECONNECTING_DESCRIPTION}
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}

export function OfflinePopup({ onHeightChange }: Readonly<OfflinePopupProps>) {
  const offline = useStore(connectionMonitorStore, (state) => state.status === "offline");
  const [shown, setShown] = useState<PopupEpisode>({
    episode: 0,
    offline: false,
    rendered: false,
  });

  useBackOnlineToast();

  if (offline !== shown.offline) {
    setShown({
      episode: offline ? shown.episode + 1 : shown.episode,
      offline,
      rendered: offline || shown.rendered,
    });
  }

  const handleExited = useCallback(() => {
    setShown((current) => (current.offline ? current : { ...current, rendered: false }));
  }, []);

  return shown.rendered ? (
    <OfflinePopupCard
      closing={!offline}
      key={shown.episode}
      onExited={handleExited}
      onHeightChange={onHeightChange}
    />
  ) : null;
}

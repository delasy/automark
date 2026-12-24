"use client";

import { Tooltip } from "@base-ui/react/tooltip";
import {
  CheckCircleIcon,
  ExclamationCircleIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { cn, touchTarget } from "@huglead/ui";
import { type CSSProperties, type ReactNode, useState } from "react";
import { Toaster, type ToasterProps } from "sonner";
import { OfflinePopup } from "../components/connection/OfflinePopup";
import {
  MOBILE_VIEWPORT_OFFSET_PX,
  TOAST_WIDTH_PX,
  toastActionClassName,
  toastCloseClassName,
  toastContentClassName,
  toastDescriptionClassName,
  toastIconClassName,
  toastSurfaceClassName,
  toastTitleClassName,
  VIEWPORT_OFFSET_PX,
} from "../components/toast-styles.constant";
import { ApiClientProvider } from "../providers/ApiClientProvider";
import { QueryProvider } from "../providers/QueryProvider";

interface ProvidersProps {
  children: ReactNode;
}

const TOAST_GAP_PX = 8;

const TOOLTIP_DELAY_MS = 450;
const TOOLTIP_TIMEOUT_MS = 600;

const TOAST_DURATION_MS = 4200;

const TOAST_WIDTH_STYLE: CSSProperties & Record<"--width", string> = {
  "--width": `${TOAST_WIDTH_PX}px`,
};

const toastIcons: ToasterProps["icons"] = {
  close: <XMarkIcon aria-hidden="true" className="size-4" />,
  error: <ExclamationCircleIcon aria-hidden="true" className="size-4.5 text-danger" />,
  info: <InformationCircleIcon aria-hidden="true" className="size-4.5 text-accent" />,
  success: <CheckCircleIcon aria-hidden="true" className="size-4.5 text-success" />,
  warning: <ExclamationTriangleIcon aria-hidden="true" className="size-4.5 text-warning-ink" />,
};

const toastOptions: ToasterProps["toastOptions"] = {
  classNames: {
    actionButton: cn(
      toastActionClassName,
      "h-8 shrink-0 cursor-pointer rounded-control-sm bg-bg-control px-3 text-label/5 font-medium",
      "text-fg shadow-control transition-colors duration-150 ease-quick hover:bg-bg-control-hover",
      "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
    ),
    cancelButton: cn(
      "h-8 shrink-0 cursor-pointer self-center rounded-control-sm px-3 text-label/5 font-medium",
      "text-fg-soft transition-colors duration-150 ease-quick hover:bg-bg-hover hover:text-fg",
      "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
    ),
    closeButton: cn(
      touchTarget,
      toastCloseClassName,
      "order-last grid size-6 shrink-0 cursor-pointer place-items-center rounded-chip",
      "transition-colors duration-150 ease-quick",
    ),
    content: toastContentClassName,
    description: toastDescriptionClassName,
    icon: toastIconClassName,
    title: toastTitleClassName,
    toast: toastSurfaceClassName,
  },
  unstyled: true,
};

interface AppToasterProps {
  topInset: number;
}

type ToasterOffset = ToasterProps["offset"];

function toasterOffset(baseTop: number, topInset: number): ToasterOffset {
  return topInset === 0 ? undefined : { top: baseTop + topInset };
}

function AppToaster({ topInset }: Readonly<AppToasterProps>) {
  const offset = toasterOffset(VIEWPORT_OFFSET_PX, topInset);
  const mobileOffset = toasterOffset(MOBILE_VIEWPORT_OFFSET_PX, topInset);

  return (
    <Toaster
      closeButton
      duration={TOAST_DURATION_MS}
      expand
      gap={TOAST_GAP_PX}
      icons={toastIcons}
      mobileOffset={mobileOffset}
      offset={offset}
      position="top-center"
      style={TOAST_WIDTH_STYLE}
      theme="light"
      toastOptions={toastOptions}
      visibleToasts={3}
    />
  );
}

function Notifications() {
  const [popupHeight, setPopupHeight] = useState(0);
  const topInset = popupHeight === 0 ? 0 : popupHeight + TOAST_GAP_PX;

  return (
    <>
      <OfflinePopup onHeightChange={setPopupHeight} />
      <AppToaster topInset={topInset} />
    </>
  );
}

export function Providers({ children }: Readonly<ProvidersProps>) {
  return (
    <QueryProvider>
      <ApiClientProvider>
        <Tooltip.Provider delay={TOOLTIP_DELAY_MS} timeout={TOOLTIP_TIMEOUT_MS}>
          {children}
        </Tooltip.Provider>
        <Notifications />
      </ApiClientProvider>
    </QueryProvider>
  );
}

"use client";

import { cn, touchTarget } from "@automark/ui";
import { Tooltip } from "@base-ui/react/tooltip";
import {
  CheckCircleIcon,
  ExclamationCircleIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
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
  error: <ExclamationCircleIcon aria-hidden="true" className="size-4 text-danger-ink" />,
  info: <InformationCircleIcon aria-hidden="true" className="size-4 text-fg-muted" />,
  success: <CheckCircleIcon aria-hidden="true" className="size-4 text-accent-ink" />,
  warning: <ExclamationTriangleIcon aria-hidden="true" className="size-4 text-warning-ink" />,
};

const toastOptions: ToasterProps["toastOptions"] = {
  classNames: {
    actionButton: cn(
      toastActionClassName,
      "h-6 shrink-0 cursor-pointer rounded-md bg-bg px-2 text-xs/5 font-medium text-fg",
      "inset-ring inset-ring-border-strong",
      "transition-colors duration-150 ease-quick hover:bg-bg-hover",
    ),
    cancelButton: cn(
      "h-6 shrink-0 cursor-pointer self-center rounded-md px-2 text-xs/5 font-medium text-fg-muted",
      "transition-colors duration-150 ease-quick hover:bg-bg-hover hover:text-fg",
    ),
    closeButton: cn(
      touchTarget,
      toastCloseClassName,
      "order-last grid size-6 shrink-0 cursor-pointer place-items-center rounded-md",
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
      theme="system"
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

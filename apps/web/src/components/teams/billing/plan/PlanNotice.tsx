"use client";

import { cn, Text } from "@automark/ui";
import {
  CheckCircleIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
} from "@heroicons/react/24/outline";
import type { ReactNode } from "react";

type PlanNoticeTone = "accent" | "danger" | "neutral" | "warning";

interface PlanNoticeToneStyle {
  ariaLabel: string | undefined;
  box: string;
  icon: ReactNode;
  text: string;
}

const ICON_CLASS = cn("mt-px size-4 shrink-0");

const TONE_STYLES: Readonly<Record<PlanNoticeTone, PlanNoticeToneStyle>> = {
  accent: {
    ariaLabel: undefined,
    box: cn("bg-accent-tint inset-ring-accent-line"),
    icon: <CheckCircleIcon className={cn(ICON_CLASS, "text-accent-ink")} />,
    text: cn("text-fg"),
  },
  danger: {
    ariaLabel: "Warning",
    box: cn("bg-danger-tint inset-ring-danger-line"),
    icon: <ExclamationTriangleIcon className={cn(ICON_CLASS, "text-danger-ink")} />,
    text: cn("text-fg-muted [&_b]:font-medium [&_b]:text-fg"),
  },
  neutral: {
    ariaLabel: undefined,
    box: cn("bg-bg-elevated inset-ring-border"),
    icon: <InformationCircleIcon className={cn(ICON_CLASS, "text-fg-muted")} />,
    text: cn("text-fg-muted [&_b]:font-medium [&_b]:text-fg"),
  },
  warning: {
    ariaLabel: "Warning",
    box: cn("bg-warning-tint inset-ring-warning-line"),
    icon: <ExclamationTriangleIcon className={ICON_CLASS} />,
    text: cn("text-warning-ink [&_b]:font-medium"),
  },
};

interface PlanNoticeProps {
  children: ReactNode;
  icon?: ReactNode;
  tone: PlanNoticeTone;
}

export function PlanNotice({ children, icon, tone }: Readonly<PlanNoticeProps>) {
  const style = TONE_STYLES[tone];

  return (
    <div
      aria-label={style.ariaLabel}
      className={cn(
        "flex items-start gap-2 rounded-lg px-3 py-2.5 text-left inset-ring",
        tone === "warning" ? "text-warning-ink" : null,
        style.box,
      )}
      role="note"
    >
      {icon ?? style.icon}

      <Text className={cn("text-dense/4.5", style.text)}>{children}</Text>
    </div>
  );
}

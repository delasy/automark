import { ExclamationTriangleIcon, InformationCircleIcon } from "@heroicons/react/24/outline";
import { cn, Text } from "@huglead/ui";
import type { ComponentType, ReactNode } from "react";

export type NoteTone = "accent" | "danger" | "neutral" | "warning";

type NoteIcon = ComponentType<{ className?: string }>;

interface NoteToneStyle {
  box: string;
  icon: NoteIcon;
  iconColor: string | null;
}

const TONE_STYLES: Readonly<Record<NoteTone, NoteToneStyle>> = {
  accent: {
    box: cn("bg-accent-wash text-accent-ink"),
    icon: InformationCircleIcon,
    iconColor: null,
  },
  danger: {
    box: cn("bg-danger-note text-danger-ink"),
    icon: ExclamationTriangleIcon,
    iconColor: null,
  },
  neutral: {
    box: cn("bg-bg-elevated text-fg-soft"),
    icon: InformationCircleIcon,
    iconColor: cn("text-fg-muted"),
  },
  warning: {
    box: cn("bg-warning-note text-warning-ink"),
    icon: ExclamationTriangleIcon,
    iconColor: null,
  },
};

interface NoteProps {
  action?: ReactNode;
  "aria-label"?: string;
  children: ReactNode;
  className?: string;
  icon?: NoteIcon;
  role?: "alert" | "note";
  tone: NoteTone;
}

export function Note({
  action,
  "aria-label": ariaLabel,
  children,
  className,
  icon,
  role = "note",
  tone,
}: Readonly<NoteProps>) {
  const { box, icon: toneIcon, iconColor } = TONE_STYLES[tone];
  const Icon = icon ?? toneIcon;

  return (
    <div
      aria-label={ariaLabel}
      className={cn("flex items-center gap-2.75 rounded-note px-3.5 py-3", box, className)}
      role={role}
    >
      <Icon className={cn("size-4.75 shrink-0", iconColor)} />
      <Text className="min-w-0 flex-1 text-pretty wrap-anywhere text-current">{children}</Text>
      {action}
    </div>
  );
}

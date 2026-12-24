import { ExclamationTriangleIcon, InformationCircleIcon } from "@heroicons/react/24/outline";
import { cn, Text } from "@huglead/ui";
import type { ComponentType, ReactNode } from "react";

type NoteTone = "accent" | "danger" | "warning";

interface NoteToneStyle {
  box: string;
  icon: ComponentType<{ className?: string }>;
}

const TONE_STYLES: Readonly<Record<NoteTone, NoteToneStyle>> = {
  accent: { box: cn("bg-accent-wash text-accent-ink"), icon: InformationCircleIcon },
  danger: { box: cn("bg-danger-note text-danger-ink"), icon: ExclamationTriangleIcon },
  warning: { box: cn("bg-warning-note text-warning-ink"), icon: ExclamationTriangleIcon },
};

interface NoteProps {
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  role?: "alert" | "note";
  tone: NoteTone;
}

export function Note({ action, children, className, role = "note", tone }: Readonly<NoteProps>) {
  const { box, icon: Icon } = TONE_STYLES[tone];

  return (
    <div
      className={cn("flex items-center gap-2.75 rounded-note px-3.5 py-3", box, className)}
      role={role}
    >
      <Icon className="size-4.75 shrink-0" />
      <Text className="min-w-0 flex-1 text-pretty wrap-anywhere text-current">{children}</Text>
      {action}
    </div>
  );
}

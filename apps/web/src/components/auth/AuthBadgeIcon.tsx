import {
  CheckIcon,
  ClockIcon,
  EnvelopeIcon,
  EnvelopeOpenIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/24/outline";
import { cn } from "@huglead/ui";
import type { ComponentType } from "react";

type AuthBadgeKind = "check" | "clock" | "failed" | "mail" | "mail-open" | "warning";

interface AuthBadgeStyle {
  icon: ComponentType<{ className?: string }>;
  tone: string;
}

const BADGE_STYLES: Readonly<Record<AuthBadgeKind, AuthBadgeStyle>> = {
  check: { icon: CheckIcon, tone: cn("bg-success-tint text-success") },
  clock: { icon: ClockIcon, tone: cn("bg-warning-tint text-warning-ink") },
  failed: { icon: ExclamationTriangleIcon, tone: cn("bg-danger-tint text-danger") },
  mail: { icon: EnvelopeIcon, tone: cn("bg-accent-wash text-accent") },
  "mail-open": { icon: EnvelopeOpenIcon, tone: cn("bg-accent-wash text-accent") },
  warning: { icon: ExclamationTriangleIcon, tone: cn("bg-warning-tint text-warning-ink") },
};

interface AuthBadgeIconProps {
  className?: string;
  kind: AuthBadgeKind;
}

export function AuthBadgeIcon({ className, kind }: Readonly<AuthBadgeIconProps>) {
  const { icon: Icon, tone } = BADGE_STYLES[kind];

  return (
    <span
      className={cn("mb-5 flex size-13 items-center justify-center rounded-[28%]", tone, className)}
    >
      <Icon className="size-6.5" />
    </span>
  );
}

import { cn } from "@huglead/ui";

type StatusTone = "danger" | "neutral" | "success" | "warning";

export interface StatusDisplay {
  label: string;
  tone: StatusTone;
}

interface StatusDotProps {
  display: StatusDisplay;
}

const TONE_CLASS: Record<StatusTone, string> = {
  danger: cn("bg-danger"),
  neutral: cn("bg-fg-subtle"),
  success: cn("bg-success-dot"),
  warning: cn("bg-warning"),
};

export function StatusDot({ display }: Readonly<StatusDotProps>) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.75 text-label/5 text-fg-soft">
      <i
        aria-hidden="true"
        className={cn("size-1.75 shrink-0 rounded-full", TONE_CLASS[display.tone])}
      />
      {display.label}
    </span>
  );
}

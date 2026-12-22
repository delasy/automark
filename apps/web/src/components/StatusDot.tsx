import { ActionHint, cn } from "@automark/ui";

type StatusTone = "danger" | "neutral" | "success" | "warning";

export interface StatusDisplay {
  label: string;
  pulse?: boolean;
  tone: StatusTone;
}

interface StatusDotProps {
  display: StatusDisplay;
  hint?: boolean;
}

const TONE_CLASS: Record<StatusTone, string> = {
  danger: cn("bg-danger"),
  neutral: cn("bg-fg-muted"),
  success: cn("bg-accent"),
  warning: cn("bg-warning"),
};

const DOT_FRAME_CLASS = cn("h-4 w-2 shrink-0 items-center");

export function StatusDot({ display, hint = true }: Readonly<StatusDotProps>) {
  const dot = (
    <>
      <i
        aria-hidden="true"
        className={cn(
          "size-2 rounded-full",
          TONE_CLASS[display.tone],
          display.pulse === true && "motion-safe:animate-pulse",
        )}
      />
      <span className="sr-only">{` ${display.label} `}</span>
    </>
  );

  if (!hint) {
    return <span className={cn("inline-flex", DOT_FRAME_CLASS)}>{dot}</span>;
  }

  return (
    <ActionHint className={DOT_FRAME_CLASS} hint={display.label}>
      {dot}
    </ActionHint>
  );
}

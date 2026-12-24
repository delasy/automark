import { ActionHint, cn } from "@huglead/ui";

type StatusTone = "danger" | "neutral" | "success" | "warning";

export interface StatusDisplay {
  label: string;
  pulse?: boolean;
  tone: StatusTone;
}

interface StatusDotProps {
  display: StatusDisplay;
  hint?: boolean;
  labelled?: boolean;
}

const TONE_CLASS: Record<StatusTone, string> = {
  danger: cn("bg-danger"),
  neutral: cn("bg-fg-subtle"),
  success: cn("bg-success-dot"),
  warning: cn("bg-warning"),
};

const DOT_FRAME_CLASS = cn("h-4 w-1.75 shrink-0 items-center");

export function StatusDot({ display, hint = true, labelled = false }: Readonly<StatusDotProps>) {
  const mark = (
    <i
      aria-hidden="true"
      className={cn(
        "size-1.75 shrink-0 rounded-full",
        TONE_CLASS[display.tone],
        display.pulse === true && "motion-safe:animate-pulse",
      )}
    />
  );

  if (labelled) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.75 text-label/5 text-fg-soft">
        {mark}
        {display.label}
      </span>
    );
  }

  const dot = (
    <>
      {mark}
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

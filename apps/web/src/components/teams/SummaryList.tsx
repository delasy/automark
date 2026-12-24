import { cn } from "@huglead/ui";
import type { ReactNode } from "react";

export interface SummaryRow {
  label: string;
  value: ReactNode;
}

type SummaryTone = "accent" | "neutral";

const TOTAL_LINE_CLASS: Readonly<Record<SummaryTone, string>> = {
  accent: cn("border-accent/14"),
  neutral: cn("border-border"),
};

interface SummaryListRowProps {
  row: SummaryRow;
}

interface SummaryListTotalProps extends SummaryListRowProps {
  tone: SummaryTone;
}

interface SummaryListProps {
  className?: string;
  rows: ReadonlyArray<SummaryRow>;
  tone: SummaryTone;
  total: SummaryRow;
}

function SummaryListRow({ row }: Readonly<SummaryListRowProps>) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-fg-muted">{row.label}</dt>
      <dd className="shrink-0 text-right font-medium text-fg tabular-nums">{row.value}</dd>
    </div>
  );
}

function SummaryListTotal({ row, tone }: Readonly<SummaryListTotalProps>) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-4 border-t pt-3.5",
        TOTAL_LINE_CLASS[tone],
      )}
    >
      <dt className="text-row/5 font-medium text-fg">{row.label}</dt>
      <dd className="shrink-0 text-right text-lg/6 font-semibold tracking-snug text-fg tabular-nums">
        {row.value}
      </dd>
    </div>
  );
}

export function SummaryList({ className, rows, tone, total }: Readonly<SummaryListProps>) {
  return (
    <dl className={cn("flex flex-col gap-3.5 text-sm/5", className)}>
      {rows.map((row) => (
        <SummaryListRow key={row.label} row={row} />
      ))}

      <SummaryListTotal row={total} tone={tone} />
    </dl>
  );
}

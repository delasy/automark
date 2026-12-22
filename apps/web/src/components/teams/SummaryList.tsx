import { cn } from "@automark/ui";
import type { ReactNode } from "react";

export interface SummaryRow {
  label: string;
  value: ReactNode;
}

interface SummaryListRowProps {
  emphasized?: boolean;
  row: SummaryRow;
  total?: boolean;
}

interface SummaryListProps {
  className?: string;
  emphasizeTotal?: boolean;
  rows: ReadonlyArray<SummaryRow>;
  total?: SummaryRow;
}

function SummaryListRow({ emphasized = false, row, total = false }: Readonly<SummaryListRowProps>) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-4",
        total ? "border-t border-border pt-1.5" : null,
      )}
    >
      <dt className={cn(emphasized ? "font-medium text-fg" : "text-fg-muted")}>{row.label}</dt>
      <dd className="font-mono text-fg tabular-nums">{row.value}</dd>
    </div>
  );
}

export function SummaryList({
  className,
  emphasizeTotal = false,
  rows,
  total,
}: Readonly<SummaryListProps>) {
  return (
    <dl className={cn("flex flex-col gap-1.5 text-sm", className)}>
      {rows.map((row) => (
        <SummaryListRow key={row.label} row={row} />
      ))}

      {total === undefined ? null : (
        <SummaryListRow emphasized={emphasizeTotal} row={total} total />
      )}
    </dl>
  );
}

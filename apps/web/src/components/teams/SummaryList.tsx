import { cn } from "@huglead/ui";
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
        total ? "border-t border-border-sky pt-3.5" : null,
      )}
    >
      <dt className={cn(emphasized ? "text-row/5 font-medium text-fg" : "text-fg-muted")}>
        {row.label}
      </dt>
      <dd
        className={cn(
          "shrink-0 text-right text-fg tabular-nums",
          emphasized ? "text-lg/6 font-semibold tracking-snug" : "font-medium",
        )}
      >
        {row.value}
      </dd>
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
    <dl className={cn("flex flex-col gap-3.5 text-sm/5", className)}>
      {rows.map((row) => (
        <SummaryListRow key={row.label} row={row} />
      ))}

      {total === undefined ? null : (
        <SummaryListRow emphasized={emphasizeTotal} row={total} total />
      )}
    </dl>
  );
}

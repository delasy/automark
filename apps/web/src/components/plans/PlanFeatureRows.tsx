import { cn } from "@automark/ui";
import type { PlanFeatureRow } from "../../lib/plan-display.util";

interface PlanFeatureRowsProps {
  className: string;
  rows: ReadonlyArray<PlanFeatureRow>;
}

export function PlanFeatureRows({ className, rows }: Readonly<PlanFeatureRowsProps>) {
  return (
    <dl className={cn("flex flex-col border-t border-border text-xs", className)}>
      {rows.map((row) => (
        <div className="flex flex-wrap items-baseline gap-x-2" key={row.label}>
          <dt className="flex-1 text-fg-muted">{row.label}</dt>
          <dd className="ml-auto shrink-0 font-mono text-fg tabular-nums">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

import { cn } from "@huglead/ui";
import type { PlanFeatureRow } from "../../lib/plan-display.util";

interface PlanFeatureRowsProps {
  className?: string;
  rows: ReadonlyArray<PlanFeatureRow>;
}

export function PlanFeatureRows({ className, rows }: Readonly<PlanFeatureRowsProps>) {
  return (
    <dl className={cn("flex flex-col gap-1.5 text-sm/5", className)}>
      {rows.map((row) => (
        <div className="flex items-baseline justify-between gap-3" key={row.label}>
          <dt className="text-fg-muted">{row.label}</dt>
          <dd className="font-semibold text-fg tabular-nums">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

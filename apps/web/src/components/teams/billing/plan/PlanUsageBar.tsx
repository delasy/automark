import { cn } from "@huglead/ui";

interface PlanUsageBarProps {
  cap: number;
  count: number;
}

export function PlanUsageBar({ cap, count }: Readonly<PlanUsageBarProps>) {
  const filledPercent = Math.min(100, (count / cap) * 100);

  return (
    <div aria-hidden="true" className="mt-3.5 h-1.75 overflow-hidden rounded-full bg-track sm:mt-4">
      <div
        className={cn("h-full rounded-full", count > cap ? "bg-danger" : "bg-accent")}
        style={{ width: `${filledPercent}%` }}
      />
    </div>
  );
}

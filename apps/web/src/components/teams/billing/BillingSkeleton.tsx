import { cn } from "@huglead/ui";

const LINE_WIDTHS = [cn("w-32"), cn("w-40"), cn("w-44"), cn("w-24")];

export function BillingSkeleton() {
  return (
    <div aria-hidden="true" className="flex items-start justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-0.5">
        {LINE_WIDTHS.map((width) => (
          <span className="flex h-5.25 items-center" key={width}>
            <span className={cn("skeleton h-3.5 max-w-full rounded-chip", width)} />
          </span>
        ))}
      </div>
      <span className="skeleton h-8 w-17 shrink-0 rounded-control-sm" />
    </div>
  );
}

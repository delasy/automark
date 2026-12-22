import { cn } from "@automark/ui";

const FIELD_WIDTHS = ["w-full", "w-full", "w-2/3"] as const;

export function BillingSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      {FIELD_WIDTHS.map((width, index) => (
        <div className="flex flex-col gap-2" key={index}>
          <div className="skeleton h-3 w-32 rounded" />
          <div className={cn("skeleton h-9 rounded-md", width)} />
        </div>
      ))}
    </div>
  );
}

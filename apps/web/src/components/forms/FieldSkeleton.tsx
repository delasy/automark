import { cn } from "@huglead/ui";

interface FieldSkeletonProps {
  className?: string;
}

export function FieldSkeleton({ className }: Readonly<FieldSkeletonProps>) {
  return (
    <div aria-hidden="true" className="flex flex-col gap-1.75">
      <span className="flex h-5 items-center">
        <span className="skeleton h-3 w-28 rounded-chip" />
      </span>
      <span className={cn("skeleton h-10 w-full rounded-control max-sm:h-11", className)} />
    </div>
  );
}

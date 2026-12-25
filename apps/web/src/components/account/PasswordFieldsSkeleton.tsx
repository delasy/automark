import { FieldSkeleton } from "../forms/FieldSkeleton";

export function PasswordFieldsSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <FieldSkeleton />
      <FieldSkeleton />
      <FieldSkeleton />
      <div className="skeleton h-9 w-35.25 rounded-control max-sm:h-11 max-sm:w-full max-sm:rounded-control-lg" />
    </div>
  );
}

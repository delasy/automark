function SkeletonField() {
  return (
    <div className="flex flex-col gap-1.75">
      <div className="flex h-5 items-center">
        <div className="skeleton h-3 w-28 rounded-chip" />
      </div>
      <div className="skeleton h-10 w-full rounded-control max-sm:h-11" />
    </div>
  );
}

export function PasswordFieldsSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <SkeletonField />
      <SkeletonField />
      <SkeletonField />
      <div className="skeleton h-9 w-35.25 rounded-control max-sm:h-11 max-sm:w-full max-sm:rounded-control-lg" />
    </div>
  );
}

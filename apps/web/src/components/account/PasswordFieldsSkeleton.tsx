function SkeletonField() {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex h-4 items-center">
        <div className="skeleton h-3 w-28 rounded" />
      </div>
      <div className="skeleton h-9 w-full rounded-md" />
    </div>
  );
}

export function PasswordFieldsSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <SkeletonField />
      <SkeletonField />
      <SkeletonField />
      <div className="skeleton h-9 w-32 self-end rounded-md" />
    </div>
  );
}

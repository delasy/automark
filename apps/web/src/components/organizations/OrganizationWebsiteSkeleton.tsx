import { cn } from "@huglead/ui";

const BAR = cn("skeleton rounded-chip");

interface OrganizationWebsiteSkeletonProps {
  canManage: boolean;
}

export function OrganizationWebsiteSkeleton({
  canManage,
}: Readonly<OrganizationWebsiteSkeletonProps>) {
  if (!canManage) {
    return <span aria-hidden="true" className={cn(BAR, "h-5 w-44")} />;
  }

  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.75">
        <span className="flex h-5 items-center">
          <span className={cn(BAR, "h-3 w-14")} />
        </span>
        <span className="skeleton h-10 w-full rounded-control max-sm:h-11" />
      </div>
      <span className="skeleton h-9 w-16 rounded-control" />
    </div>
  );
}

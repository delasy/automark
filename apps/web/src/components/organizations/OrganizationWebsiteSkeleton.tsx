import { FieldSkeleton } from "../forms/FieldSkeleton";

interface OrganizationWebsiteSkeletonProps {
  canManage: boolean;
}

export function OrganizationWebsiteSkeleton({
  canManage,
}: Readonly<OrganizationWebsiteSkeletonProps>) {
  if (!canManage) {
    return <span aria-hidden="true" className="skeleton h-5 w-44 rounded-chip" />;
  }

  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <FieldSkeleton />
      <span className="skeleton h-9 w-16 rounded-control" />
    </div>
  );
}

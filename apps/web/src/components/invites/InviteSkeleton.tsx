import { InviteShell } from "./InviteShell";

export function InviteSkeleton() {
  return (
    <InviteShell>
      <div aria-hidden="true">
        <div className="skeleton mb-5 size-13 rounded-[28%]" />
        <div className="flex h-7.25 items-center">
          <div className="skeleton h-5.5 w-48 max-w-full rounded-chip" />
        </div>
        <div className="mt-1.5 mb-6">
          <div className="flex h-5.5 items-center">
            <div className="skeleton h-3.5 w-full rounded-chip" />
          </div>
          <div className="flex h-5.5 items-center">
            <div className="skeleton h-3.5 w-2/3 rounded-chip" />
          </div>
        </div>
        <div className="skeleton h-11 w-full rounded-control-lg" />
      </div>
    </InviteShell>
  );
}

import { InviteShell } from "./InviteShell";

export function InviteSkeleton() {
  return (
    <InviteShell>
      <div className="flex flex-col gap-5" aria-hidden="true">
        <div className="flex flex-col gap-1.5">
          <div className="flex h-7 items-center">
            <div className="skeleton h-5 w-48 max-w-full rounded-sm" />
          </div>
          <div>
            <div className="flex h-5.5 items-center">
              <div className="skeleton h-3.5 w-full rounded-sm" />
            </div>
            <div className="flex h-5.5 items-center">
              <div className="skeleton h-3.5 w-2/3 rounded-sm" />
            </div>
          </div>
        </div>
        <div className="skeleton h-9 w-full rounded-md" />
      </div>
    </InviteShell>
  );
}

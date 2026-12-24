import { cn } from "@huglead/ui";
import { InviteShell } from "../invites/InviteShell";

const BAR = cn("skeleton rounded-chip");

export function OauthConsentSkeleton() {
  return (
    <InviteShell>
      <div aria-hidden="true">
        <div className="skeleton mb-5 size-13 rounded-[28%]" />
        <div className="flex h-7.25 items-center">
          <div className={cn(BAR, "h-5.5 w-64 max-w-full")} />
        </div>
        <div className="mt-1.5 mb-6">
          <div className="flex h-5.5 items-center">
            <div className={cn(BAR, "h-3.5 w-3/4")} />
          </div>
          <div className="flex h-5.5 items-center">
            <div className={cn(BAR, "h-3.5 w-1/3")} />
          </div>
        </div>
        <div className="mb-4">
          <div className="flex h-5.25 items-center">
            <div className={cn(BAR, "h-3.5 w-full")} />
          </div>
          <div className="flex h-5.25 items-center">
            <div className={cn(BAR, "h-3.5 w-3/5")} />
          </div>
        </div>
        <div className="skeleton mb-4 h-16 w-full rounded-note" />
        <div className="flex flex-col gap-2.5">
          <div className="skeleton h-11 w-full rounded-control-lg" />
          <div className="skeleton h-11 w-full rounded-control-lg" />
        </div>
      </div>
    </InviteShell>
  );
}

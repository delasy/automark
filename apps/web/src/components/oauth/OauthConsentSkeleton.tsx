import { cn } from "@huglead/ui";
import { OauthShell } from "./OauthShell";

const BAR = cn("skeleton rounded-sm");

export function OauthConsentSkeleton() {
  return (
    <OauthShell>
      <div className="flex flex-col gap-5" aria-hidden="true">
        <div className="flex flex-col gap-1.5">
          <div className="flex h-7 items-center">
            <div className={cn(BAR, "h-5 w-60 max-w-full")} />
          </div>
          <div className="flex h-5.5 items-center">
            <div className={cn(BAR, "h-3.5 w-3/4")} />
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <div>
            <div className="flex h-5.5 items-center">
              <div className={cn(BAR, "h-3.5 w-full")} />
            </div>
            <div className="flex h-5.5 items-center">
              <div className={cn(BAR, "h-3.5 w-2/5")} />
            </div>
          </div>
          <div>
            <div className="flex h-5.5 items-center">
              <div className={cn(BAR, "h-3.5 w-full")} />
            </div>
            <div className="flex h-5.5 items-center">
              <div className={cn(BAR, "h-3.5 w-1/3")} />
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-2.5">
          <div className="skeleton h-9 w-full rounded-md" />
          <div className="skeleton h-9 w-full rounded-md" />
        </div>
      </div>
    </OauthShell>
  );
}

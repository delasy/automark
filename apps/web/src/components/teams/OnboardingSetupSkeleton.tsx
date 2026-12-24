import { cn } from "@huglead/ui";
import type { OnboardingSetupStep } from "../../lib/onboarding-setup";
import { LogoTile } from "../LogoTile";

const FIELD_WIDTHS = ["w-full", "w-full", "w-2/3"] as const;

const BAR = cn("skeleton rounded-sm");

interface OnboardingSetupSkeletonProps {
  step: OnboardingSetupStep | null;
}

function CardZones() {
  return (
    <div className="flex flex-col gap-4 rounded-card bg-bg-elevated p-5 inset-ring inset-ring-border">
      {FIELD_WIDTHS.map((width, index) => (
        <span className={cn("skeleton h-9 rounded-md", width)} key={index} />
      ))}
    </div>
  );
}

export function OnboardingSetupSkeleton({ step }: Readonly<OnboardingSetupSkeletonProps>) {
  return (
    <div className="flex min-h-full w-full items-center justify-center px-4 pt-6 pb-30">
      <div aria-hidden="true" className="flex w-full max-w-md flex-col gap-7">
        <div className="flex flex-col items-center gap-4">
          <LogoTile className="size-9" />

          <div className="flex w-full flex-col items-center gap-1.5">
            <div className="flex h-8 w-full items-center justify-center">
              <span className={cn(BAR, "h-6 w-56 max-w-full")} />
            </div>
            <div className="flex h-5.5 w-full items-center justify-center">
              <span className={cn(BAR, "h-3 w-72 max-w-full")} />
            </div>
          </div>
        </div>

        <CardZones />

        {step === null ? null : <span className="skeleton h-8 w-40 self-center rounded-md" />}
      </div>
    </div>
  );
}

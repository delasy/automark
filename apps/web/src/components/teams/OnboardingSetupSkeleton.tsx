import { selfServePlanKeys } from "@automark/shared/constants";
import { cn } from "@automark/ui";
import type { OnboardingSetupStep } from "../../lib/onboarding-setup";
import { LogoTile } from "../LogoTile";
import { stepWidths, type OnboardingStepWidth } from "./onboarding-step-width";

const FIELD_WIDTHS = ["w-full", "w-full", "w-2/3"] as const;

const FEATURE_ROW_WIDTHS = [cn("w-4/5"), cn("w-3/4"), cn("w-2/3")] as const;

const BAR = cn("skeleton rounded-sm");

interface SetupSkeletonLayout {
  back: boolean;
  width: OnboardingStepWidth;
}

const STEP_LAYOUTS: Readonly<Record<OnboardingSetupStep, SetupSkeletonLayout>> = {
  address: { back: true, width: "md" },
  payment: { back: true, width: "md" },
  plan: { back: true, width: "xl" },
};

const UNKNOWN_STEP_LAYOUT: SetupSkeletonLayout = { back: false, width: "md" };

interface OnboardingSetupSkeletonProps {
  step: OnboardingSetupStep | null;
}

function PlanZones() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-center">
        <span className="skeleton h-8 w-48 rounded-lg" />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {selfServePlanKeys.map((plan) => (
          <div
            className="flex flex-col gap-4 rounded-card bg-bg-elevated p-4 inset-ring inset-ring-border"
            key={plan}
          >
            <div className="flex h-5 items-center">
              <span className={cn(BAR, "h-3.5 w-16")} />
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex flex-col gap-0.5">
                <div className="flex h-8 items-center">
                  <span className={cn(BAR, "h-6 w-28")} />
                </div>
                <div className="flex h-4 items-center">
                  <span className={cn(BAR, "h-3 w-20")} />
                </div>
              </div>
              <div className="flex h-5 items-center">
                <span className={cn(BAR, "h-3.5 w-40 max-w-full")} />
              </div>
            </div>
            <div className="flex flex-col gap-1.5 border-t border-border pt-3">
              {FEATURE_ROW_WIDTHS.map((width) => (
                <div className="flex h-4 items-center" key={width}>
                  <span className={cn(BAR, "h-3", width)} />
                </div>
              ))}
            </div>
            <span className="skeleton mt-auto h-8 w-full rounded-md" />
          </div>
        ))}
      </div>

      <div className="flex h-5 items-center justify-center">
        <span className={cn(BAR, "h-3.5 w-64 max-w-full")} />
      </div>
    </div>
  );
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
  const layout = step === null ? UNKNOWN_STEP_LAYOUT : STEP_LAYOUTS[step];
  const isPlanStep = step === "plan";

  return (
    <div className="flex min-h-full w-full items-center justify-center px-4 pt-6 pb-30">
      <div
        aria-hidden="true"
        className={cn("flex w-full flex-col gap-7", stepWidths[layout.width])}
      >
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

        {isPlanStep ? <PlanZones /> : <CardZones />}

        {layout.back ? <span className="skeleton h-8 w-40 self-center rounded-md" /> : null}
      </div>
    </div>
  );
}

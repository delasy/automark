import { selfServePlanKeys } from "@huglead/shared/constants";
import { cn } from "@huglead/ui";
import type { OnboardingSetupStep } from "../../lib/onboarding-setup";
import { LogoTile } from "../LogoTile";
import { stepWidths } from "./onboarding-step-width";
import {
  stepCardClassName,
  stepColumnClassName,
  stepPageClassName,
  stepTileClassName,
} from "./OnboardingStepShell";

const BAR = cn("skeleton block rounded-chip");
const FIELD_BOX = cn("skeleton block h-10.5 w-full rounded-control max-sm:h-11");
const SUBMIT_BOX = cn("skeleton block h-11 w-full rounded-control-lg");

const FULL_ROW_LABELS = [cn("w-28"), cn("w-24"), cn("w-24")] as const;
const HALF_ROW_LABELS = [cn("w-10"), cn("w-26"), cn("w-20"), cn("w-14")] as const;
const TERMS_LINES = [cn("w-full"), cn("w-full"), cn("w-2/3")] as const;
const SUMMARY_ROWS = [cn("w-20"), cn("w-16"), cn("w-10"), cn("w-16")] as const;

interface OnboardingSetupSkeletonProps {
  step: OnboardingSetupStep | null;
}

interface FieldZoneProps {
  labelWidth: string;
}

function FieldZone({ labelWidth }: Readonly<FieldZoneProps>) {
  return (
    <div className="flex flex-col gap-1.75">
      <span className="flex h-5 items-center">
        <span className={cn(BAR, "h-3", labelWidth)} />
      </span>
      <span className={FIELD_BOX} />
    </div>
  );
}

function PlanCardZone() {
  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto] content-start gap-x-3 rounded-dialog bg-bg p-4.5",
        "shadow-panel md:grid-cols-1 md:p-6",
      )}
    >
      <span className="flex h-7.25 items-center md:h-6">
        <span className={cn(BAR, "h-4 w-16")} />
      </span>
      <span className="flex h-7.25 items-center md:mt-3.5 md:h-10.5">
        <span className={cn(BAR, "h-5 w-16 md:h-7.5 md:w-28")} />
      </span>
      <span className="mt-0.5 flex h-5 items-center max-md:hidden">
        <span className={cn(BAR, "h-3 w-22")} />
      </span>
      <span className="col-span-full mt-1 flex h-5 items-center md:mt-3">
        <span className={cn(BAR, "h-3 w-44 max-w-full")} />
      </span>
      <span
        className={cn(
          "col-span-full mt-1 flex h-5 items-center justify-between",
          "md:my-4.5 md:h-11 md:border-y md:border-border",
        )}
      >
        <span className={cn(BAR, "h-3 w-14")} />
        <span className={cn(BAR, "h-3 w-4")} />
      </span>
      <span className={cn("skeleton col-span-full h-9 w-full rounded-control max-md:mt-3.5")} />
    </div>
  );
}

function PlanZones() {
  return (
    <>
      <span className="skeleton mx-auto mb-4 block h-10 w-66 rounded-note md:mb-5.5" />

      <div className="grid gap-3 md:grid-cols-3 md:gap-3.5">
        {selfServePlanKeys.map((plan) => (
          <PlanCardZone key={plan} />
        ))}
      </div>

      <div
        className={cn(
          "mt-3 flex h-16.5 items-center justify-between rounded-panel bg-bg/75 pr-3 pl-4.5",
          "ring ring-border-sky md:mt-3.5 md:h-15 md:pr-3.5 md:pl-5",
        )}
      >
        <span className={cn(BAR, "h-3.5 w-44 md:w-60")} />
        <span className="skeleton block h-8 w-24 rounded-control-sm" />
      </div>
    </>
  );
}

function AddressZones() {
  return (
    <div className={cn(stepCardClassName, "flex flex-col gap-4")}>
      {FULL_ROW_LABELS.map((labelWidth, index) => (
        <FieldZone key={index} labelWidth={labelWidth} />
      ))}
      <div className="grid gap-x-3.5 gap-y-4 min-[30rem]:grid-cols-2">
        {HALF_ROW_LABELS.map((labelWidth) => (
          <FieldZone key={labelWidth} labelWidth={labelWidth} />
        ))}
      </div>
      <span className={cn(SUBMIT_BOX, "mt-1.5")} />
    </div>
  );
}

function PaymentZones() {
  return (
    <div className="grid gap-3.5 lg:grid-cols-[22.5rem_minmax(0,1fr)]">
      <div className="flex flex-col rounded-feature bg-accent-wash p-4.5 ring ring-accent/14 sm:p-7">
        <span className="mb-4.75 flex h-6 items-center">
          <span className={cn(BAR, "h-4.5 w-40")} />
        </span>
        <div className="flex flex-col gap-3.5">
          {SUMMARY_ROWS.map((labelWidth, index) => (
            <span className="flex h-5 items-center justify-between" key={index}>
              <span className={cn(BAR, "h-3", labelWidth)} />
              <span className={cn(BAR, "h-3 w-14")} />
            </span>
          ))}
          <span className="flex items-center justify-between border-t border-border-sky pt-3.5">
            <span className="flex h-6 items-center">
              <span className={cn(BAR, "h-3.5 w-40")} />
            </span>
            <span className="flex h-6 items-center">
              <span className={cn(BAR, "h-4.5 w-16")} />
            </span>
          </span>
        </div>
        <span className="mt-auto flex flex-col pt-5">
          {TERMS_LINES.map((lineWidth, index) => (
            <span className="flex h-5 items-center" key={index}>
              <span className={cn(BAR, "h-3", lineWidth)} />
            </span>
          ))}
        </span>
      </div>

      <div className={cn(stepCardClassName, "min-h-132 sm:min-h-137")}>
        <span className="flex h-6 items-center">
          <span className={cn(BAR, "h-4.5 w-34")} />
        </span>
      </div>
    </div>
  );
}

function UnknownStepZones() {
  return (
    <div className={cn(stepCardClassName, "flex flex-col gap-4")}>
      <FieldZone labelWidth="w-24" />
      <FieldZone labelWidth="w-16" />
      <span className={cn(SUBMIT_BOX, "mt-1.5")} />
    </div>
  );
}

function StepZones({ step }: Readonly<OnboardingSetupSkeletonProps>) {
  switch (step) {
    case "address":
      return <AddressZones />;
    case "payment":
      return <PaymentZones />;
    case "plan":
      return <PlanZones />;
    case null:
      return <UnknownStepZones />;
  }
}

export function OnboardingSetupSkeleton({ step }: Readonly<OnboardingSetupSkeletonProps>) {
  return (
    <div className={stepPageClassName}>
      <div aria-hidden="true" className={cn(stepColumnClassName, stepWidths[step ?? "details"])}>
        <LogoTile className={stepTileClassName} />

        <span className="flex h-8.5 items-center sm:h-9">
          <span className={cn(BAR, "h-6 w-56")} />
        </span>
        <span
          className={cn(
            "mt-2 mb-4.5 flex h-5.75 w-full items-center justify-center sm:mb-7 sm:h-6",
            step === "address" || step === "plan" ? "h-11.5" : null,
            step === null ? "h-11.5 sm:h-12" : null,
            step === "payment" ? "h-17.25 sm:h-12" : null,
          )}
        >
          <span className={cn(BAR, "h-3.5 w-80 max-w-full")} />
        </span>

        <div className="w-full">
          <StepZones step={step} />
        </div>

        {step === null ? null : (
          <span className="mt-3 flex h-9 items-center sm:mt-4.5">
            <span className={cn(BAR, "h-3.5 w-36")} />
          </span>
        )}
      </div>
    </div>
  );
}

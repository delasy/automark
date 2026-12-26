import { cn } from "@huglead/ui";
import { LogoTile } from "../LogoTile";
import {
  stepCardClassName,
  stepColumnClassName,
  stepPageClassName,
  stepTileClassName,
} from "./onboarding-step.constant";

const BAR = cn("skeleton block rounded-chip");
const LABEL_WIDTHS = [cn("w-24"), cn("w-16")] as const;

export function OnboardingSetupSkeleton() {
  return (
    <div className={stepPageClassName}>
      <div aria-hidden="true" className={stepColumnClassName}>
        <LogoTile className={stepTileClassName} />

        <span className="flex h-8.5 items-center sm:h-9">
          <span className={cn(BAR, "h-6 w-56")} />
        </span>
        <span className="mt-2 mb-4.5 flex h-11.5 w-full items-center justify-center sm:mb-7 sm:h-6">
          <span className={cn(BAR, "h-3.5 w-80 max-w-full")} />
        </span>

        <div className={cn(stepCardClassName, "flex flex-col gap-4")}>
          {LABEL_WIDTHS.map((width) => (
            <div className="flex flex-col gap-1.75" key={width}>
              <span className="flex h-5 items-center">
                <span className={cn(BAR, "h-3", width)} />
              </span>
              <span className="skeleton block h-10.5 w-full rounded-control max-sm:h-11" />
            </div>
          ))}
          <span className="skeleton mt-1.5 block h-11 w-full rounded-control-lg" />
        </div>
      </div>
    </div>
  );
}

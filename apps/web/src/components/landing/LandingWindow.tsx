import { cn } from "@huglead/ui";
import type { ReactNode } from "react";

interface LandingWindowProps {
  label: string;
  left: ReactNode;
  right: ReactNode;
}

const halfClassName = cn("p-4.5 pb-5.5 landing-tile:px-8 landing-tile:pt-7 landing-tile:pb-8");

export function LandingWindow({ label, left, right }: Readonly<LandingWindowProps>) {
  return (
    <div
      aria-label={label}
      className={cn(
        "grid w-full max-w-260 overflow-clip rounded-landing-panel bg-bg text-left",
        "shadow-landing-price landing-tile:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]",
        "landing-tile:rounded-landing-tile",
      )}
      role="img"
    >
      <div aria-hidden="true" className="contents">
        <div className={cn(halfClassName, "bg-landing-tint")}>{left}</div>
        <div className={halfClassName}>{right}</div>
      </div>
    </div>
  );
}

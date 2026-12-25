import { cn } from "@huglead/ui";
import type { ReactNode } from "react";

interface LandingTileProps {
  children: ReactNode;
  className?: string;
  label: string;
}

/**
 * A value's picture, read as one image. 690x620 from 750px, else as wide as the page up to 440px,
 * where `className` sets the phone height.
 */
export function LandingTile({ children, className, label }: Readonly<LandingTileProps>) {
  return (
    <div
      aria-label={label}
      className={cn(
        "relative isolate mx-auto w-full max-w-110 overflow-clip rounded-landing-panel",
        "landing-tile:h-155 landing-tile:w-172.5 landing-tile:max-w-none",
        "landing-tile:shrink-0 landing-tile:rounded-landing-tile",
        className,
      )}
      role="img"
    >
      <div aria-hidden="true" className="contents">
        {children}
      </div>
    </div>
  );
}

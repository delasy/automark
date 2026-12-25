import { cn } from "@huglead/ui";
import type { ReactNode } from "react";
import type { LandingPhotoSources } from "./landing-photos";
import { LandingPhoto } from "./LandingPhoto";

interface LandingTileProps {
  children: ReactNode;
  className?: string;
  label: string;
  photo: LandingPhotoSources;
}

/**
 * A value's picture, read as one image. 690x620 from 750px, else as wide as the page up to 440px,
 * where `className` sets the phone height. The phone crop is 440px wide and stays centered.
 */
export function LandingTile({ children, className, label, photo }: Readonly<LandingTileProps>) {
  return (
    <div
      aria-label={label}
      className={cn(
        "relative isolate mx-auto flex w-full max-w-110 flex-col overflow-clip",
        "rounded-landing-panel landing-tile:h-155 landing-tile:min-h-0 landing-tile:w-172.5",
        "landing-tile:max-w-none landing-tile:shrink-0 landing-tile:rounded-landing-tile",
        "max-[24rem]:text-pretty min-[30rem]:text-pretty landing-tile:text-wrap",
        className,
      )}
      role="img"
    >
      <div aria-hidden="true" className="contents">
        <div className="absolute inset-y-0 left-1/2 w-110 -translate-x-1/2 landing-tile:w-full">
          <LandingPhoto alt="" className="object-top" photo={photo} />
        </div>
        {children}
      </div>
    </div>
  );
}

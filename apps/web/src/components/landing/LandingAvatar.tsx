import { cn } from "@huglead/ui";
import type { LandingPortrait } from "../../content/marketing-copy";
import { PORTRAIT_PHOTOS } from "./landing-photos";
import { LandingPhoto } from "./LandingPhoto";

interface LandingAvatarProps {
  className?: string;
  portrait: LandingPortrait;
}

export function LandingAvatar({ className, portrait }: Readonly<LandingAvatarProps>) {
  return (
    <span
      className={cn(
        "relative block shrink-0 overflow-clip rounded-full bg-landing-soon",
        "outline -outline-offset-1 outline-black/8",
        className,
      )}
    >
      <LandingPhoto alt="" photo={PORTRAIT_PHOTOS[portrait]} />
    </span>
  );
}

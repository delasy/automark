import { cn } from "@automark/ui";
import { brandWordmark } from "../lib/brand";
import { LogoTile } from "./LogoTile";

interface LogoLockupProps {
  wordmarkClassName?: string;
}

export function LogoLockup({ wordmarkClassName }: Readonly<LogoLockupProps>) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoTile className="size-5.5" />
      <span
        className={cn(
          "font-display text-[22px] leading-none font-bold tracking-[-0.03em] text-fg",
          "[text-box:trim-both_cap_alphabetic]",
          wordmarkClassName,
        )}
      >
        {brandWordmark}
      </span>
    </span>
  );
}

import { cn, Peaks } from "@huglead/ui";
import type { ComponentPropsWithoutRef } from "react";

interface BluePanelProps extends ComponentPropsWithoutRef<"section"> {
  glowClassName?: string;
  peaksClassName?: string;
}

export function BluePanel({
  children,
  className,
  glowClassName = cn("via-85% to-banner-end xl:via-70%"),
  peaksClassName = cn("h-31.25 w-62.5 opacity-40 md:h-57.5 md:w-115 xl:opacity-100"),
  ...props
}: Readonly<BluePanelProps>) {
  return (
    <section
      className={cn(
        "relative isolate flex flex-col overflow-hidden rounded-feature",
        "bg-linear-120/srgb from-banner-start via-accent",
        glowClassName,
        className,
      )}
      {...props}
    >
      <Peaks
        className={cn("absolute right-0 bottom-0 -z-10 overflow-visible", peaksClassName)}
        variant="banner"
      />
      {children}
    </section>
  );
}

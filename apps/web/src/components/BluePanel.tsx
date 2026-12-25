import { cn, Peaks } from "@huglead/ui";
import type { ComponentPropsWithoutRef } from "react";

export function BluePanel({
  children,
  className,
  ...props
}: Readonly<ComponentPropsWithoutRef<"section">>) {
  return (
    <section
      className={cn(
        "relative isolate flex flex-col overflow-hidden rounded-feature",
        "bg-linear-120/srgb from-banner-start via-accent via-90% to-banner-end",
        className,
      )}
      {...props}
    >
      <Peaks
        className="absolute right-0 bottom-0 -z-10 h-57.5 w-115 overflow-visible opacity-50"
        variant="banner"
      />
      {children}
    </section>
  );
}

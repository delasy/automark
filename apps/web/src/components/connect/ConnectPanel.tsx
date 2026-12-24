import { cn, Heading } from "@huglead/ui";
import type { ReactNode } from "react";
import { marketingSurfaceClassName } from "../marketing/marketing-surface.constant";
import { marketingHeadingClassName } from "../marketing/marketing-type.constant";

interface ConnectPanelProps {
  aside?: ReactNode;
  children: ReactNode;
  id: string;
  name: string;
  quiet?: boolean;
}

export function ConnectPanel({
  aside,
  children,
  id,
  name,
  quiet = false,
}: Readonly<ConnectPanelProps>) {
  const headingId = `${id}-heading`;

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "grid gap-x-10 px-5 outline-none md:grid-cols-[14.75rem_minmax(0,1fr)] md:px-8",
        quiet
          ? "items-center gap-y-1.5 rounded-dialog bg-white/62 py-4.5 ring ring-border-sky md:py-5"
          : cn(marketingSurfaceClassName, "gap-y-5 rounded-dialog pt-5 pb-5.5 md:pt-7 md:pb-7.5"),
      )}
      id={id}
      tabIndex={-1}
    >
      <div className="min-w-0">
        <Heading
          className={cn(quiet ? "text-lead/5.75 tracking-snug" : marketingHeadingClassName(24))}
          id={headingId}
          level={2}
        >
          {name}
        </Heading>
        {aside}
      </div>

      <div className="min-w-0">{children}</div>
    </section>
  );
}

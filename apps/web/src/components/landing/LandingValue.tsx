import { cn, Text } from "@huglead/ui";
import type { ReactNode } from "react";
import type { LandingValueCopy } from "../../content/marketing-copy";
import { LandingHeadline } from "./LandingHeadline";
import { LandingReveal } from "./LandingReveal";

interface LandingValueProps {
  badge?: ReactNode;
  /** The value's `LandingTile`. */
  children: ReactNode;
  className?: string;
  copy: LandingValueCopy;
  detailClassName?: string;
  headlineClassName?: string;
  id: string;
  /** Puts the tile left of the text from 1280px. The text always comes first in the HTML. */
  tileLeft?: boolean;
}

/** One value: its words above its tile, side by side from 1280px. */
export function LandingValue({
  badge,
  children,
  className,
  copy: { detail, first, second },
  detailClassName,
  headlineClassName,
  id,
  tileLeft = false,
}: Readonly<LandingValueProps>) {
  const headingId = `${id}-heading`;

  return (
    <section
      aria-labelledby={headingId}
      className={cn("px-5 py-18 sm:px-6 landing-tile:py-24 xl:px-10 xl:py-28", className)}
      id={id}
    >
      <div
        className={cn(
          "mx-auto flex max-w-110 flex-col gap-8 landing-tile:max-w-172.5 landing-tile:gap-10",
          "xl:max-w-300 xl:flex-row xl:items-center xl:justify-between xl:gap-6",
          tileLeft ? "xl:flex-row-reverse" : "",
        )}
      >
        <div
          className={cn(
            "flex flex-col items-start gap-3.5 landing-tile:gap-5 xl:w-121.5 xl:shrink-0",
            tileLeft ? "xl:pl-12" : "",
          )}
        >
          {badge}
          <LandingHeadline
            className={headlineClassName}
            first={first}
            id={headingId}
            second={second}
            size="value"
          />
          <Text
            className={cn(
              "max-w-107.5 text-lead/6.25 tracking-landing-copy text-pretty text-landing-fg-muted",
              "sm:text-lg/6.75",
              detailClassName,
            )}
          >
            {detail}
          </Text>
        </div>

        <LandingReveal className="xl:shrink-0">{children}</LandingReveal>
      </div>
    </section>
  );
}

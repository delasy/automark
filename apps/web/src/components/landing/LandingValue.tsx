import { Chip, cn, Text } from "@huglead/ui";
import type { ReactNode } from "react";
import type { LandingValueCopy } from "../../content/marketing-copy";
import { LandingHeadline } from "./LandingHeadline";
import { LandingReveal } from "./LandingReveal";

interface LandingValueProps {
  badge?: string;
  children: ReactNode;
  className?: string;
  copy: LandingValueCopy;
  detailClassName?: string;
  id: string;
  tileLeft?: boolean;
}

export function LandingValue({
  badge,
  children,
  className,
  copy: { detail, first, second },
  detailClassName,
  id,
  tileLeft = false,
}: Readonly<LandingValueProps>) {
  const headingId = `${id}-heading`;

  return (
    <section
      aria-labelledby={headingId}
      className={cn("px-5 py-18 sm:px-6 landing-tile:py-24 xl:px-10", className)}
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
          {badge === undefined ? null : (
            <span aria-hidden="true" className="flex">
              <Chip className="h-7 rounded-full bg-landing-soon px-3 text-label/5 tracking-normal text-landing-soon-ink">
                {badge}
              </Chip>
            </span>
          )}
          <LandingHeadline
            first={first}
            id={headingId}
            prefix={badge}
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

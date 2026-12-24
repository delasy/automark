"use client";

import { ChevronLeftIcon } from "@heroicons/react/24/outline";
import { Button, cn, Heading, Text } from "@huglead/ui";
import type { ReactNode } from "react";
import { LogoTile } from "../LogoTile";

export interface OnboardingStepBack {
  label: string;
  onClick: () => void;
}

interface OnboardingStepShellProps {
  back?: OnboardingStepBack;
  children: ReactNode;
  description: ReactNode;
  heading: string;
}

export const stepPageClassName = cn(
  "flex w-full flex-1 flex-col items-center px-4 pt-3.5 sm:px-8 sm:pt-7",
  "pb-[calc(3rem+var(--consent-height,0px))] sm:pb-[calc(5rem+var(--consent-height,0px))]",
);

export const stepColumnClassName = cn("flex w-full max-w-130 min-w-0 flex-col items-center");

export const stepTileClassName = cn("mb-5 size-12 max-sm:hidden");

export const stepCardClassName = cn("w-full rounded-feature bg-bg p-4.5 shadow-panel sm:p-7");

export function OnboardingStepShell({
  back,
  children,
  description,
  heading,
}: Readonly<OnboardingStepShellProps>) {
  return (
    <div className={stepPageClassName}>
      <div className={stepColumnClassName}>
        <LogoTile className={stepTileClassName} />

        <Heading
          className={cn(
            "text-center text-heading-28 text-balance",
            "sm:text-3xl/9 sm:tracking-display",
          )}
          level={2}
        >
          {heading}
        </Heading>
        <Text
          className={cn(
            "mt-2 mb-4.5 max-w-135 text-center text-prose/5.75 text-fg-soft",
            "text-pretty max-sm:px-2.5 sm:mb-7 sm:text-base/6 sm:tracking-snug",
          )}
        >
          {description}
        </Text>

        <div className={stepCardClassName}>{children}</div>

        {back === undefined ? null : (
          <Button className="mt-3 sm:mt-4.5" color="neutral" onClick={back.onClick} variant="plain">
            <ChevronLeftIcon />
            {back.label}
          </Button>
        )}
      </div>
    </div>
  );
}

"use client";

import { ChevronLeftIcon } from "@heroicons/react/24/outline";
import { Button, cn, Heading, Text } from "@huglead/ui";
import type { ReactNode } from "react";
import type { OnboardingProgressState } from "../../lib/onboarding-progress";
import { LogoTile } from "../LogoTile";
import { Note } from "../Note";
import { OnboardingProgress } from "./OnboardingProgress";

export interface OnboardingStepBack {
  label: string;
  onClick: () => void;
}

interface OnboardingStepShellProps {
  aside?: ReactNode;
  back?: OnboardingStepBack;
  children: ReactNode;
  description: ReactNode;
  heading: string;
  narrow?: boolean;
  notice?: string | null;
  progress?: OnboardingProgressState | null;
  wide?: boolean;
}

export const stepPageClassName = cn(
  "flex w-full flex-1 flex-col items-center px-4 pt-3.5 sm:px-8 sm:pt-7",
  "pb-[calc(3rem+var(--consent-height,0px))] sm:pb-[calc(5rem+var(--consent-height,0px))]",
);

export const stepColumnClassName = cn("flex w-full max-w-130 min-w-0 flex-col items-center");

export const stepTileClassName = cn("mb-5 size-12 max-sm:hidden");

export const stepCardClassName = cn("w-full rounded-feature bg-bg p-4.5 shadow-panel sm:p-7");

export function OnboardingStepShell({
  aside,
  back,
  children,
  description,
  heading,
  narrow = false,
  notice = null,
  progress = null,
  wide = false,
}: Readonly<OnboardingStepShellProps>) {
  return (
    <div className={stepPageClassName}>
      <div
        className={cn(
          stepColumnClassName,
          wide ? "max-w-160" : null,
          aside === undefined ? null : "lg:max-w-215",
        )}
      >
        <LogoTile className={stepTileClassName} />
        {progress === null ? null : <OnboardingProgress progress={progress} />}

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

        {notice === null ? null : (
          <Note className="mb-3.5 w-full" tone="accent">
            {notice}
          </Note>
        )}

        {aside === undefined ? (
          <div className={cn(stepCardClassName, narrow ? "max-w-115" : null)}>{children}</div>
        ) : (
          <div className="grid w-full gap-3.5 lg:grid-cols-[22.5rem_minmax(0,1fr)]">
            <div className="self-start rounded-feature bg-accent-wash p-4.5 ring ring-accent/14 sm:p-7">
              {aside}
            </div>
            <div className={cn(stepCardClassName, "flex min-w-0 flex-col justify-center")}>
              {children}
            </div>
          </div>
        )}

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

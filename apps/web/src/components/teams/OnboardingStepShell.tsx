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
  footer?: ReactNode;
  heading: string;
  lead?: ReactNode;
  navAction?: ReactNode;
  onSkip?: () => void;
  skipPending?: boolean;
  stickyFooter?: boolean;
}

interface OnboardingStepNavProps {
  back?: OnboardingStepBack;
  navAction?: ReactNode;
  onSkip?: () => void;
  skipPending: boolean;
}

function OnboardingStepNav({
  back,
  navAction,
  onSkip,
  skipPending,
}: Readonly<OnboardingStepNavProps>) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {back === undefined ? null : (
        <Button color="neutral" onClick={back.onClick} size="sm" variant="outline">
          <ChevronLeftIcon className="size-4" />
          {back.label}
        </Button>
      )}
      {onSkip === undefined ? null : (
        <Button
          color="neutral"
          onClick={onSkip}
          size="sm"
          status={skipPending ? "pending" : "idle"}
          variant="plain"
        >
          Skip for now
        </Button>
      )}
      {navAction}
    </div>
  );
}

export function OnboardingStepShell({
  back,
  children,
  description,
  footer,
  heading,
  lead,
  navAction,
  onSkip,
  skipPending = false,
  stickyFooter = false,
}: Readonly<OnboardingStepShellProps>) {
  const hasNav = back !== undefined || onSkip !== undefined || navAction !== undefined;

  return (
    <div className="flex min-h-full w-full items-center justify-center px-4 pt-6 pb-30">
      <div className="flex w-full max-w-md min-w-0 flex-col gap-7">
        <div className="flex flex-col items-center gap-4 text-center">
          {lead ?? <LogoTile className="size-9" />}

          <div className="flex flex-col gap-1.5">
            <Heading className="text-balance" level={2}>
              {heading}
            </Heading>
            <Text className="mx-auto max-w-130 text-pretty text-fg-muted">{description}</Text>
          </div>
        </div>

        <div className="flex flex-col gap-4 rounded-card bg-bg-elevated p-5 inset-ring inset-ring-border">
          {children}
        </div>

        {hasNav || footer !== undefined ? (
          <div
            className={cn(
              "flex flex-col gap-7",
              stickyFooter
                ? cn(
                    "sticky bottom-0 z-10 -my-4 bg-bg py-4",
                    "before:pointer-events-none before:absolute before:inset-x-0 before:-top-3",
                    "before:h-3 before:bg-linear-to-t before:from-bg before:to-transparent",
                  )
                : null,
            )}
          >
            {footer}
            {hasNav ? (
              <OnboardingStepNav
                back={back}
                navAction={navAction}
                onSkip={onSkip}
                skipPending={skipPending}
              />
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

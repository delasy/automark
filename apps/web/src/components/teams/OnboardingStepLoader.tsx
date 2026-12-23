"use client";

import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { Text } from "@huglead/ui";

interface OnboardingStepLoaderProps {
  label: string;
}

export function OnboardingStepLoader({ label }: Readonly<OnboardingStepLoaderProps>) {
  return (
    <div className="flex flex-col items-center gap-3 py-8">
      <ArrowPathIcon aria-hidden="true" className="size-5 text-fg-muted motion-safe:animate-spin" />
      <Text className="text-sm text-fg-muted">{label}</Text>
    </div>
  );
}

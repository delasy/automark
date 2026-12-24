"use client";

import { Text } from "@huglead/ui";
import { LoadingRing } from "../LoadingRing";

interface OnboardingStepLoaderProps {
  label: string;
}

export function OnboardingStepLoader({ label }: Readonly<OnboardingStepLoaderProps>) {
  return (
    <div className="flex flex-col items-center gap-4 py-5.5 text-center">
      <LoadingRing />
      <Text className="text-card/5.5 font-medium text-fg-soft">{label}</Text>
    </div>
  );
}

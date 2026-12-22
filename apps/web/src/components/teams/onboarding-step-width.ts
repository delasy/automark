import { cn } from "@automark/ui";

export type OnboardingStepWidth = "md" | "lg" | "xl";

export const stepWidths: Readonly<Record<OnboardingStepWidth, string>> = {
  md: cn("max-w-md"),
  lg: cn("max-w-180"),
  xl: cn("max-w-4xl"),
};

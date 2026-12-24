import { cn } from "@huglead/ui";

export type OnboardingStepWidth = "activating" | "address" | "details" | "payment" | "plan";

export const stepWidths: Readonly<Record<OnboardingStepWidth, string>> = {
  activating: cn("max-w-115"),
  address: cn("max-w-130"),
  details: cn("max-w-115"),
  payment: cn("max-w-215"),
  plan: cn("max-w-250"),
};

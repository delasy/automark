import { cn } from "@huglead/ui";
import { siteLinkFocusClassName } from "../layouts/site-nav.constant";

export type MarketingHeadingStep = 20 | 24 | 32 | 40 | 48 | 56 | 64 | 72;

const headingStepClassNames: Record<MarketingHeadingStep, string> = {
  20: cn("text-heading-20 tracking-snug"),
  24: cn("text-heading-24 tracking-heading"),
  32: cn("text-heading-32 tracking-heading"),
  40: cn("text-heading-40 tracking-display"),
  48: cn("text-heading-48 tracking-display"),
  56: cn("text-heading-56 tracking-display"),
  64: cn("text-heading-64 tracking-display"),
  72: cn("text-heading-72 tracking-display"),
};

const headingStepMdClassNames: Record<MarketingHeadingStep, string> = {
  20: cn("md:text-heading-20 md:tracking-snug"),
  24: cn("md:text-heading-24 md:tracking-heading"),
  32: cn("md:text-heading-32 md:tracking-heading"),
  40: cn("md:text-heading-40 md:tracking-display"),
  48: cn("md:text-heading-48 md:tracking-display"),
  56: cn("md:text-heading-56 md:tracking-display"),
  64: cn("md:text-heading-64 md:tracking-display"),
  72: cn("md:text-heading-72 md:tracking-display"),
};

export function marketingHeadingClassName(
  step: MarketingHeadingStep,
  mdStep?: MarketingHeadingStep,
): string {
  return cn(
    "font-sans font-semibold text-fg",
    headingStepClassNames[step],
    mdStep === undefined ? "" : headingStepMdClassNames[mdStep],
  );
}

export const marketingInlineLinkClassName = cn(
  "rounded-sm font-medium text-accent underline decoration-transparent underline-offset-3",
  "transition-colors duration-150 ease-quick hover:decoration-current",
  siteLinkFocusClassName,
);

export const marketingTitleLinkClassName = cn(
  "rounded-sm decoration-fg-subtle underline-offset-4 hover:underline",
  siteLinkFocusClassName,
);

export const marketingEyebrowClassName = cn("text-label/5 font-medium text-fg-soft");

export const marketingMetaClassName = cn("text-dense/5 text-fg-soft");

import { cn } from "@automark/ui";
import { siteLinkFocusClassName } from "../layouts/site-nav.constant";

export type MarketingHeadingStep = 20 | 24 | 32 | 40 | 48 | 56 | 64 | 72;

const headingStepClassNames: Record<MarketingHeadingStep, string> = {
  20: cn("text-heading-20 tracking-display"),
  24: cn("text-heading-24 tracking-heading"),
  32: cn("text-heading-32 tracking-heading"),
  40: cn("text-heading-40 tracking-heading-tight"),
  48: cn("text-heading-48 tracking-heading-tight"),
  56: cn("text-heading-56 tracking-heading-tight"),
  64: cn("text-heading-64 tracking-heading-tight"),
  72: cn("text-heading-72 tracking-heading-tight"),
};

const headingStepMdClassNames: Record<MarketingHeadingStep, string> = {
  20: cn("md:text-heading-20 md:tracking-display"),
  24: cn("md:text-heading-24 md:tracking-heading"),
  32: cn("md:text-heading-32 md:tracking-heading"),
  40: cn("md:text-heading-40 md:tracking-heading-tight"),
  48: cn("md:text-heading-48 md:tracking-heading-tight"),
  56: cn("md:text-heading-56 md:tracking-heading-tight"),
  64: cn("md:text-heading-64 md:tracking-heading-tight"),
  72: cn("md:text-heading-72 md:tracking-heading-tight"),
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
  "rounded-sm text-fg underline decoration-fg/45 underline-offset-3",
  "transition-colors duration-150 ease-quick hover:decoration-fg",
  siteLinkFocusClassName,
);

export const marketingTitleLinkClassName = cn(
  "rounded-sm decoration-fg-subtle underline-offset-4 hover:underline",
  siteLinkFocusClassName,
);

export const marketingEyebrowClassName = cn("font-mono text-xs/4 font-medium text-fg-muted");

export const marketingMetaClassName = cn("font-mono text-dense/5 text-fg-muted");

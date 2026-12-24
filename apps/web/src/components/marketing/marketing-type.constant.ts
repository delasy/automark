import { cn } from "@huglead/ui";
import { siteLinkFocusClassName } from "../layouts/site-nav.constant";

type MarketingHeadingStep = 24 | 28 | 36;
type MarketingHeadingMdStep = 26 | 34 | 36 | 40 | 44 | 46 | 54 | 66;

const headingStepClassNames: Record<MarketingHeadingStep, string> = {
  24: cn("text-heading-24 tracking-heading"),
  28: cn("text-heading-28 tracking-heading"),
  36: cn("text-heading-36 tracking-display"),
};

const headingStepMdClassNames: Record<MarketingHeadingMdStep, string> = {
  26: cn("md:text-heading-26 md:tracking-title"),
  34: cn("md:text-heading-34 md:tracking-display"),
  36: cn("md:text-heading-36 md:tracking-display"),
  40: cn("md:text-heading-40 md:tracking-hero"),
  44: cn("md:text-heading-44 md:tracking-title"),
  46: cn("md:text-heading-46 md:tracking-title"),
  54: cn("md:text-heading-54 md:tracking-hero"),
  66: cn("md:text-heading-66 md:tracking-hero"),
};

export function marketingHeadingClassName(
  step: MarketingHeadingStep,
  mdStep?: MarketingHeadingMdStep,
): string {
  return cn(
    "font-sans font-semibold text-fg",
    headingStepClassNames[step],
    mdStep === undefined ? "" : headingStepMdClassNames[mdStep],
  );
}

export const marketingInlineLinkClassName = cn("rounded-sm font-medium", siteLinkFocusClassName);

export const marketingInverseLinkClassName = cn(
  marketingInlineLinkClassName,
  "text-accent-fg focus-visible:outline-accent-fg",
);

export const marketingTitleLinkClassName = cn(
  "rounded-sm decoration-fg-subtle underline-offset-4 hover:underline",
  siteLinkFocusClassName,
);

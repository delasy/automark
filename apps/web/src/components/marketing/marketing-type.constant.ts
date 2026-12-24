import { cn } from "@huglead/ui";
import { siteLinkFocusClassName } from "../layouts/site-nav.constant";

type MarketingHeadingStep = 24 | 28 | 36;
type MarketingHeadingMdStep = 36 | 44 | 46 | 52 | 66;

const headingStepClassNames: Record<MarketingHeadingStep, string> = {
  24: cn("text-heading-24 tracking-heading"),
  28: cn("text-heading-28 tracking-heading"),
  36: cn("text-heading-36 tracking-display"),
};

const headingStepMdClassNames: Record<MarketingHeadingMdStep, string> = {
  36: cn("md:text-heading-36 md:tracking-display"),
  44: cn("md:text-heading-44 md:tracking-title"),
  46: cn("md:text-heading-46 md:tracking-title"),
  52: cn("md:text-heading-52 md:tracking-title"),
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

export const marketingTitleLinkClassName = cn(
  "rounded-sm decoration-fg-subtle underline-offset-4 hover:underline",
  siteLinkFocusClassName,
);

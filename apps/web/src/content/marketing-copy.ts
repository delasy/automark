export interface MarketingPageCopy {
  description: string;
  heading: string;
  intro: string;
  title: string;
}

export const SIGNUP_CTA_LABEL = "Sign up";

export const LOGIN_CTA_LABEL = "Log in";

export const LANDING_COPY = {
  heading: "The fastest way to run your team's work",
  intro:
    "Automark gives your team one shared workspace. Sign in with a password, a magic link or Google, invite your teammates, and pick the plan that fits.",
} as const;

export const CHANGELOG_COPY: MarketingPageCopy = {
  title: "Automark changelog: every update, newest first",
  description: "Every update to Automark, newest first: new features, improvements and fixes.",
  heading: "Every update to Automark, newest first",
  intro: "New features, improvements and fixes.",
};

export const CHANGELOG_EYEBROW = "Changelog";

export const PRICING_COPY: MarketingPageCopy = {
  title: "Automark pricing: one flat price per team",
  description:
    "Every Automark plan costs one flat price per team, billed monthly or annually. Pick a plan when you create your team.",
  heading: "What Automark costs",
  intro: "One flat price per team, billed monthly, or annually at a discount.",
};

export const PRICING_EYEBROW = "Pricing";

export const PRICING_RECOMMENDED_LABEL = "Recommended";

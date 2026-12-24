import { PLAN_MONTHLY_PRICE } from "./plan-price";

export interface MarketingPageCopy {
  description: string;
  heading: string;
  intro?: string;
  title: string;
}

export const SIGNUP_CTA_LABEL = "Sign up";

export const LOGIN_CTA_LABEL = "Log in";

export const LANDING_COPY = {
  heading: "The fastest way to run your team's work",
  intro:
    "Huglead gives your team one shared workspace. Sign in with a password, a magic link or Google, and invite your teammates.",
} as const;

export const CHANGELOG_COPY: MarketingPageCopy = {
  title: "Huglead changelog: every update, newest first",
  description: "Every update to Huglead, newest first: new features, improvements and fixes.",
  heading: "Every update to Huglead, newest first",
  intro: "New features, improvements and fixes.",
};

export const CHANGELOG_EYEBROW = "Changelog";

export const CONNECT_COPY: MarketingPageCopy = {
  title: "Connect Huglead to Claude, ChatGPT, Gemini, Antigravity or Grok",
  description:
    "One URL connects Huglead to the AI assistant you already use. Steps for Claude, ChatGPT, the Gemini app, Antigravity and Grok.",
  heading: "Connect your assistant",
  intro: "Add this URL to the assistant you already use. You do it once.",
};

export const PRICING_COPY: MarketingPageCopy = {
  title: `Huglead pricing: ${PLAN_MONTHLY_PRICE}`,
  description: `Huglead is one plan at ${PLAN_MONTHLY_PRICE} with everything included and no usage limits. Cancel any time.`,
  heading: "One plan. Everything included.",
};

export const PRICING_EYEBROW = "Pricing";

export const PRICING_INCLUDED: readonly string[] = [
  "Leads from Reddit, X, LinkedIn and news",
  "A written message for each lead",
  "Works inside the AI assistant you already use",
  "No usage limits",
];

export const PRICING_TERMS = "Cancel any time. Tax may be added at checkout.";

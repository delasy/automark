import { limits } from "@huglead/shared/constants";
import { brandHeadline } from "../lib/brand";
import { FIRST_PAYMENT_REFUND_DAYS, PLAN_MONTHLY_PRICE } from "./plan-price";

export interface MarketingPageCopy {
  description: string;
  heading: string;
  intro?: string;
  title: string;
}

export const SIGNUP_CTA_LABEL = "Sign up";

export const LOGIN_CTA_LABEL = "Log in";

const LANDING_SENDER_LINE = "You send it.";

export const LANDING_COPY = {
  connectLabel: "See how to connect",
  heading: brandHeadline,
  intro: `Huglead searches Reddit, X, LinkedIn and the news every day for people asking for what you sell. Your assistant gets each lead with the source, the reason to write now and a message. ${LANDING_SENDER_LINE}`,
} as const;

interface LandingStep {
  detail: string;
  title: string;
}

export const LANDING_STEPS_HEADING = "How it works";

export const LANDING_STEPS: readonly LandingStep[] = [
  {
    title: "Connect your assistant",
    detail: "Add one URL to the assistant you already use.",
  },
  {
    title: "Tell it your website",
    detail: "Ask it to set up Huglead for yourwebsite.com.",
  },
  {
    title: "Review your leads",
    detail: "Send the messages you like.",
  },
];

export const LANDING_EXAMPLE = {
  company: "Brindlewick Cargo",
  heading: "What a lead looks like",
  label: "Example",
  message:
    "Hi Tamsin, I saw your post about the route spreadsheet. We make a route planner for small delivery teams. Want to see it?",
  person: "Tamsin Vellacourt",
  post: "Our delivery routes live in a spreadsheet and it breaks every Monday. What do small teams use instead?",
  role: "Operations lead",
  sender: LANDING_SENDER_LINE,
  source: "Found in a public LinkedIn post",
  whyNow: "She is asking for a replacement and has not named one yet.",
} as const;

export const LANDING_CONTROL = {
  heading: "You stay in control",
  promise: "Huglead never sends a message.",
  sender: "You do, or your assistant does in your own browser when you ask it to.",
} as const;

export const LANDING_PRICE = {
  pricingLabel: "See pricing",
  terms: "Cancel any time.",
} as const;

export const CHANGELOG_COPY: MarketingPageCopy = {
  title: "Huglead changelog: every update, newest first",
  description: "Every update to Huglead, newest first: new features, improvements and fixes.",
  heading: "Every update to Huglead, newest first",
  intro: "New features, improvements and fixes.",
};

export const CONNECT_COPY: MarketingPageCopy = {
  title: "Connect Huglead to Claude, ChatGPT, Gemini, Antigravity or Grok",
  description:
    "One URL connects Huglead to the AI assistant you already use. Steps for Claude, ChatGPT, the Gemini app, Antigravity and Grok.",
  heading: "Connect your assistant",
  intro: "Add this URL to the assistant you already use. You do it once.",
};

export const PRICING_COPY: MarketingPageCopy = {
  title: `Huglead pricing: ${PLAN_MONTHLY_PRICE}`,
  description: `Huglead is one plan at ${PLAN_MONTHLY_PRICE} with everything included for up to ${String(limits.MAX_PRODUCTS_PER_TEAM)} products. Cancel any time.`,
  heading: "One plan. Everything included.",
};

export const PRICING_INCLUDED: readonly string[] = [
  "Leads from Reddit, X, LinkedIn and news",
  "A written message for each lead",
  "Works inside the AI assistant you already use",
  `Up to ${String(limits.MAX_PRODUCTS_PER_TEAM)} products, with no limit on leads`,
];

export const PRICING_TERMS = "Cancel any time. Tax may be added at checkout.";

export const PRICING_REFUND = `${FIRST_PAYMENT_REFUND_DAYS}-day refund on your first payment`;

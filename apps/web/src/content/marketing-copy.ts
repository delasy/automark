import {
  FIRST_PAYMENT_REFUND_DAYS,
  PLAN_MONTHLY_PRICE,
  PLAN_PER_INTERVAL,
  PLAN_PRICE,
} from "./plan-price";

export interface MarketingPageCopy {
  description: string;
  heading: string;
  intro?: string;
  title: string;
}

export const SIGNUP_CTA_LABEL = "Sign up";

export const LOGIN_CTA_LABEL = "Log in";

export const LANDING_COPY = {
  badge: "Powered by context.dev",
  connectLabel: "Connect Huglead",
  loginLabel: "Sign in",
  signupLabel: "Get started",
} as const;

export const LANDING_EXAMPLE = {
  company: "Brindlewick Cargo",
  initials: "TV",
  message:
    "Hi Tamsin, I saw your post about the route spreadsheet. We make a route planner for small delivery teams. Want to see it?",
  person: "Tamsin Vellacourt",
  post: "Our delivery routes live in a spreadsheet and it breaks every Monday. What do small teams use instead?",
  question: "What do small teams use instead?",
  source: "Found in a public LinkedIn post",
  whyNow: "She is asking for a replacement and has not named one yet.",
} as const;

export interface LandingValueCopy {
  detail: string;
  first: string;
  /** What a screen reader hears in place of the value's picture. */
  pictureLabel: string;
  second: string;
}

export const LANDING_SIGNALS: LandingValueCopy = {
  first: "We find your clients",
  second: "at the right moment",
  detail:
    "Huglead looks every day for people who ask for what you sell, and tells you why now is the time to write.",
  pictureLabel:
    "Example: Huglead finds a public LinkedIn post by Tamsin Vellacourt, who asks for a replacement for her route spreadsheet",
};

export interface LandingFeedPost {
  initials: string;
  person: string;
  post: string;
  role: string;
}

/** The posts above and below the lead's own one, which Huglead passes over. */
export const LANDING_FEED: Record<"after" | "before", LandingFeedPost> = {
  before: {
    initials: "RA",
    person: "Rhoswen Attlee",
    post: "Two new forklifts on the floor today. Everyone came out to look.",
    role: "Warehouse manager",
  },
  after: {
    initials: "DM",
    person: "Dacre Millbrook",
    post: "Early start, clear roads, coffee still warm at the last stop. More days like this one, please. Thank you to everyone on the morning shift.",
    role: "Dispatcher",
  },
};

export const LANDING_SCORING: LandingValueCopy = {
  first: "The right ones",
  second: "rise to the top",
  detail:
    "Each person is scored on intent and fit, so your list starts with the one most likely to buy.",
  pictureLabel: "Example: four leads ranked by score. Tamsin Vellacourt is first with 94",
};

export const LANDING_TOP_SCORE = { fit: 92, intent: 96, total: 94 } as const;

export type LandingChannel = "email" | "linkedin" | "news" | "reddit" | "x";

export interface LandingRankedLead {
  channel: LandingChannel;
  initials: string;
  name: string;
  reason: string;
  score: number;
}

/** The leads after the first one, best first. */
export const LANDING_RANKED_LEADS: readonly [
  LandingRankedLead,
  LandingRankedLead,
  LandingRankedLead,
] = [
  {
    channel: "reddit",
    initials: "OP",
    name: "Osric Penhallow",
    reason: "Is there a simple way to plan twelve drops a day?",
    score: 89,
  },
  {
    channel: "x",
    initials: "IQ",
    name: "Ines Quarrington",
    reason: "Our courier app doubled its price. Open to ideas.",
    score: 84,
  },
  {
    channel: "news",
    initials: "HW",
    name: "Hollins & Wray Bakery",
    reason: "Opens a second depot and hires a dispatcher",
    score: 74,
  },
];

export const LANDING_OUTREACH: LandingValueCopy = {
  first: "Multi-channel outreach",
  second: "powered by your AI agent",
  detail:
    "Soon your agent will reach out on LinkedIn, X and email. Today you do it, or an assistant that can use your browser does.",
  pictureLabel:
    "Example, coming soon: your agent writes to three leads by LinkedIn message, X reply and email",
};

export const LANDING_OFFER = {
  label: "What you sell",
  text: "A route planner for small delivery teams",
} as const;

export interface LandingOutreachMessage {
  channel: LandingChannel;
  subject?: string;
  text: string;
  title: string;
}

export const LANDING_OUTREACH_MESSAGES: readonly [
  LandingOutreachMessage,
  LandingOutreachMessage,
  LandingOutreachMessage,
] = [
  {
    channel: "linkedin",
    text: LANDING_EXAMPLE.message,
    title: "LinkedIn message to Tamsin",
  },
  {
    channel: "x",
    text: "If you are replacing that courier app, our route planner may fit. Want a look?",
    title: "Reply to Ines on X",
  },
  {
    channel: "email",
    subject: "Your second depot",
    text: "Congratulations on the second depot. We make a route planner for small delivery teams. Could it help your new dispatcher?",
    title: "Email to Hollins & Wray",
  },
];

interface LandingSetupStepCopy {
  detail: string;
  pictureLabel: string;
  title: string;
}

export const LANDING_SETUP = {
  first: "One prompt to set up,",
  second: "live in minutes",
} as const;

export const LANDING_SETUP_STEPS: Record<"answer" | "prompt" | "search", LandingSetupStepCopy> = {
  prompt: {
    title: "Enter your website",
    detail: "Connect your assistant once, then send one prompt.",
    pictureLabel:
      "Example: the Huglead URL is connected and the prompt says Set up Huglead for yourwebsite.com",
  },
  search: {
    title: "Your agent finds your buyers",
    detail: "Huglead works out who buys from you. With a plan, it searches every day.",
    pictureLabel: "Example: Huglead searches Reddit, X, LinkedIn and news for small delivery teams",
  },
  answer: {
    title: "Leads land in your assistant",
    detail: "Each one comes with a message. Send the ones you like.",
    pictureLabel: "Example: the assistant lists two new leads, best first",
  },
};

export const LANDING_PRICING = {
  first: "One flat price,",
  second: "nothing to compare",
  includedLabel: "Everything you need is included",
} as const;

export const LANDING_PRICING_INCLUDED: readonly string[] = [
  "Leads from Reddit, X, LinkedIn and news",
  "A written message for each lead",
  "Works inside the AI assistant you already use",
  "One product, with no limit on leads",
];

export const LANDING_FAQ = {
  first: "Good questions,",
  second: "short answers",
  hint: "Tap a question to ask it",
} as const;

interface LandingFaqCopy {
  answer: string;
  question: string;
}

export type LandingFaqId =
  "assistants" | "cost" | "license" | "messages" | "ranking" | "setup" | "sources";

export const LANDING_FAQ_ANSWERS: Record<LandingFaqId, LandingFaqCopy> = {
  sources: {
    question: "Where does Huglead find leads?",
    answer:
      "Reddit, X, LinkedIn and the news. It searches every day for people who ask for what you sell.",
  },
  assistants: {
    question: "Which AI assistants does it work with?",
    answer:
      "Claude, ChatGPT, the Gemini app, Antigravity and Grok, if your plan and region allow connectors. You add one URL, once.",
  },
  messages: {
    question: "Does Huglead send messages for me?",
    answer:
      "No. It writes a message for each lead. You send it, or an assistant that can use your browser does when you ask it to.",
  },
  ranking: {
    question: "How does it choose who comes first?",
    answer: "Each person is scored on intent and fit. The best ones are at the top of your list.",
  },
  setup: {
    question: "How long does setup take?",
    answer:
      "A few minutes. Give your assistant your website, and Huglead works out your customer, offer and competitors.",
  },
  cost: {
    question: "What does it cost?",
    answer: `${PLAN_PRICE} ${PLAN_PER_INTERVAL} for everything. You can cancel any time, and your first payment can be refunded for ${FIRST_PAYMENT_REFUND_DAYS} days.`,
  },
  license: {
    question: "Is Huglead open source?",
    answer: "Yes, under the AGPL-3.0 license. The code is on GitHub.",
  },
};

export const LANDING_CLOSING = {
  first: "Someone is asking",
  second: "for what you sell",
  detail: "Connect your assistant and find out who.",
  photoAlt: "A cabin in the mountains at night, with a lit window and a glowing Huglead sign",
} as const;

export const LANDING_FOOTER = {
  pitch: "Huglead finds people who show in public that they want what you sell.",
  license: "Open source under AGPL-3.0",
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
};

export const PRICING_COPY: MarketingPageCopy = {
  title: `Huglead pricing: ${PLAN_MONTHLY_PRICE}`,
  description: `Huglead is one plan at ${PLAN_MONTHLY_PRICE} for each organization, with everything included. One organization covers one product. Cancel any time.`,
  heading: "One plan. Everything included.",
};

export const PRICING_INCLUDED: readonly string[] = [
  "Leads from Reddit, X, LinkedIn and news",
  "A written message for each lead",
  "Works inside the AI assistant you already use",
  "One organization, for one product",
  "No limit on leads",
];

export const PRICING_TERMS = "Cancel any time. Tax may be added at checkout.";

export const PRICING_REFUND = `${FIRST_PAYMENT_REFUND_DAYS}-day refund on your first payment`;

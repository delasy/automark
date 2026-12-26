import { FIRST_PROMPT_WEBSITE } from "./connect-assistants";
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
  connectLabel: "Connect Huglead",
  loginLabel: "Sign in",
  pricingLabel: "Pricing",
  poweredByLabel: "Powered by",
  poweredByName: "Context.dev",
  findLeadsLabel: "Find my first leads",
  signupLabel: "Get started",
} as const;

export type LandingChannel = "email" | "linkedin" | "news" | "reddit" | "x";

export type LandingPortrait = "bakery" | "greg" | "megan" | "rachel";

export const LANDING_HERO = {
  description:
    "Stop guessing from contact lists. Huglead reads Reddit, X, LinkedIn and the news every day, and brings you a reason to write and a message to send. For founders who do their own sales.",
} as const;

export const LANDING_FREE_LEADS_NOTE = `See up to five real leads free, no card. Written messages come with the ${PLAN_PRICE} plan.`;

export const LANDING_WHY_NOW_LABEL = "Why now";

export const LANDING_EXAMPLE = {
  answer: "Rachel Bennett runs operations at Brindlewick Cargo and wants to replace a spreadsheet.",
  assistantLabel: "Your assistant",
  company: "Brindlewick Cargo",
  message:
    "Hi Rachel, I saw your post about the route spreadsheet. We make a route planner for small delivery teams. Want to see it?",
  messageLabel: "Message to send",
  person: "Rachel Bennett",
  pictureLabel:
    "Example: Rachel Bennett asks on LinkedIn what to use instead of a route spreadsheet. Your assistant shows the post, why now is a good time to write, and a message to send",
  portrait: "rachel",
  post: "Our delivery routes live in a spreadsheet and it breaks every Monday.",
  prompt: "Who needs a route planner today?",
  question: "What do small teams use instead?",
  role: "Operations manager, Brindlewick Cargo",
  source: "Public LinkedIn post",
  whyNow: "Asked for a replacement and has not picked one yet.",
} as const;

export interface LandingValueCopy {
  detail: string;
  first: string;
  pictureLabel: string;
  second: string;
}

export const LANDING_FIRST_LEADS = {
  first: "See who is asking",
  second: "before you pay",
  detail:
    "Sign up and tell Huglead your website. It works out who buys from you and spends a few minutes looking. You see up to five real people and the reason each one is there.",
  after:
    "Subscribe if you like what you see. Each lead then gets a written message, and new ones show up in the app and in your AI assistant.",
  pictureLabel:
    "Example: Huglead reads yourwebsite.com, works out that small delivery teams buy from it, and lists three first leads",
  website: { label: "Your website", text: FIRST_PROMPT_WEBSITE },
  buyers: { label: "Who buys from you", text: "Small delivery teams" },
  jobTitles: { label: "Job titles", titles: ["Operations manager", "Owner", "Dispatcher"] },
  leadsLabel: "Your first leads",
} as const;

export interface LandingFirstLead {
  channel: LandingChannel;
  name: string;
  reason: string;
  role?: string;
  source: string;
}

export const LANDING_FIRST_LEADS_FOUND: readonly LandingFirstLead[] = [
  {
    channel: "linkedin",
    name: "Greg Sullivan",
    reason: "Plans twelve drops a day by hand and wants something simpler.",
    role: "Owner, Fennimore Flowers",
    source: "Asked on LinkedIn",
  },
  {
    channel: "reddit",
    name: "u/example_dispatcher",
    reason: "Wants to stop texting each driver their stops every morning.",
    source: "Asked on Reddit",
  },
  {
    channel: "x",
    name: "Megan Walsh",
    reason: "Their courier app doubled its price and they want another.",
    role: "Courier, self-employed",
    source: "Complained on X",
  },
];

const LANDING_GREG_POST = "Is there a simple way to plan twelve drops a day?";

export const LANDING_COMPARE = {
  first: "A list gives you a name.",
  second: "Huglead gives you a reason to write.",
  detail: {
    before: "Contact databases are big. ",
    claim: "Apollo advertises more than 240 million contacts",
    claimUrl: "https://www.apollo.io/",
    after:
      ". Huglead starts from something recent, most often a public post, so you know what to say.",
  },
  pictureLabel:
    "Example: the same person as a row in a contact list, and as a lead in Huglead with the post they wrote",
} as const;

export const LANDING_COMPARE_PERSON = {
  email: "greg@fennimoreflowers.example",
  firm: "Retail, 11 to 50 employees",
  leadLabel: "In Huglead",
  listLabel: "On a contact list",
  name: "Greg Sullivan",
  portrait: "greg",
  post: LANDING_GREG_POST,
  role: "Owner, Fennimore Flowers",
  whyNow: "Has outgrown planning by hand and is asking what to use.",
} as const;

export const LANDING_REPLY_RATE = {
  closing: "Huglead is new, so we have no reply rate of our own to show yet.",
  quote:
    "“The overall average reply rate is 3.43% with top-performers of users exceeding 10% reply rates (2-4x higher)”",
  rate: "3.43%",
  sentence: "is the average reply rate for cold email sent through Instantly in 2025.",
  source: "Instantly, Cold Email Benchmark Report 2026",
  sourceUrl: "https://instantly.ai/cold-email-benchmark-report-2026",
} as const;

export const LANDING_SCORING: LandingValueCopy = {
  first: "Start with the person",
  second: "most likely to buy",
  detail:
    "Everyone gets a score from 0 to 100 for how much they need something like yours and how well they fit your customer. Anyone below 70 stays off your list.",
  pictureLabel: "Example: four leads in order of score. Rachel Bennett is first with 94",
};

export const LANDING_TOP_SCORE = { fit: 92, need: 96, total: 94 } as const;

export interface LandingRankedLead {
  channel: LandingChannel;
  name: string;
  portrait: LandingPortrait;
  reason: string;
  score: number;
}

export const LANDING_RANKED_LEADS: readonly [
  LandingRankedLead,
  LandingRankedLead,
  LandingRankedLead,
] = [
  {
    channel: "linkedin",
    name: "Greg Sullivan",
    portrait: "greg",
    reason: LANDING_GREG_POST,
    score: 89,
  },
  {
    channel: "x",
    name: "Megan Walsh",
    portrait: "megan",
    reason: "Our courier app doubled its price. Open to ideas.",
    score: 84,
  },
  {
    channel: "news",
    name: "Cooper & Lane Bakery",
    portrait: "bakery",
    reason: "Opens a second depot, hires a dispatcher",
    score: 74,
  },
];

export const LANDING_OUTREACH: LandingValueCopy = {
  first: "Your agent reaches out",
  second: "on LinkedIn, X and email",
  detail: "It sends each person the message written for them. You take over when they answer.",
  pictureLabel:
    "Example, marked Soon: your agent writes to three leads by LinkedIn message, X reply and email",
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
    text: "Hi Greg, I saw your post about planning twelve drops a day. We make a route planner for small delivery teams. Want to see it?",
    title: "LinkedIn message to Greg",
  },
  {
    channel: "x",
    text: "If you are replacing that courier app, our route planner may fit. Want a look?",
    title: "Reply to Megan on X",
  },
  {
    channel: "email",
    subject: "Your second depot",
    text: "Congratulations on the second depot. We make a route planner for small delivery teams. Could it help your new dispatcher?",
    title: "Email to Cooper & Lane",
  },
];

export const LANDING_PRICING = {
  first: "One plan,",
  second: "no limit on leads",
  includedLabel: "What you get",
} as const;

export const LANDING_PRICING_INCLUDED: readonly string[] = [
  "No more searching four places by hand every day",
  "You know why each person is worth a message",
  "You start from a written message, in the app or in your AI assistant",
  "Covers one product you sell",
];

export const LANDING_FAQ = {
  first: "Questions to ask",
  second: "before you sign up",
  hint: "Tap a question to ask it",
} as const;

interface LandingFaqCopy {
  answer: string;
  question: string;
}

export type LandingFaqId =
  "assistants" | "cost" | "difference" | "license" | "messages" | "preview" | "sources";

export const LANDING_FAQ_ANSWERS: Record<LandingFaqId, LandingFaqCopy> = {
  difference: {
    question: "How is this different from a contact list?",
    answer:
      "A contact list tells you who exists. Huglead starts from something recent, most often a public post asking for something like yours, and shows you what it found.",
  },
  sources: {
    question: "Where does Huglead find leads?",
    answer:
      "Reddit, X, LinkedIn and the news. Most leads are people who wrote a public post. Some are companies in the news, such as one that is hiring for the job you help with.",
  },
  messages: {
    question: "Does Huglead send messages for me?",
    answer:
      "You press send. Huglead writes the message and links to the person. An assistant that can use your browser can also send it when you ask.",
  },
  preview: {
    question: "Can I see leads before I pay?",
    answer:
      "Yes. You get one free search of Reddit, X and LinkedIn, with up to five leads and no card. It can come back empty, and on busy days it may be unavailable. Messages are written once you subscribe.",
  },
  assistants: {
    question: "Which assistants can I use?",
    answer:
      "Claude, ChatGPT, the Gemini app, Antigravity and Grok. Some need a certain plan or country. The Connect page lists each one with its steps.",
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
  first: "See who is asking",
  second: "for what you sell",
  photoAlt:
    "A wooden house at night, with warm light in its tall windows and a glowing Huglead sign",
} as const;

export const LANDING_FOOTER = {
  pitch: "Huglead finds people who ask in public for what you sell.",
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

import type { BuyingEvent, MessageTone } from "@huglead/storage-values";

export const defaultTrackedEvents: readonly BuyingEvent[] = ["funding"];

export const industries = [
  "Accounting and finance",
  "Advertising and marketing",
  "Agriculture and food",
  "Architecture and construction",
  "Arts and entertainment",
  "Automotive",
  "Consulting",
  "Consumer goods",
  "Design",
  "E-commerce and retail",
  "Education",
  "Energy and environment",
  "Healthcare",
  "Hospitality and travel",
  "HR and recruiting",
  "Insurance",
  "IT services",
  "Legal",
  "Logistics and transport",
  "Manufacturing",
  "Media and publishing",
  "Nonprofit",
  "Real estate",
  "Software",
  "Sports and fitness",
  "Telecommunications",
  "Other",
] as const;

export const toneVoices: Readonly<Record<MessageTone, string>> = {
  professional: "Formal and polished, in full sentences",
  conversational: "Friendly and casual, like a message to a colleague",
  direct: "Bold and confident, short and to the point",
};

export const productLimits = {
  account: { MAX_LENGTH: 300 },
  companySearch: { MAX_LENGTH: 80, MIN_LENGTH: 3 },
  competitors: { MAX_ITEMS: 6 },
  description: { MAX_LENGTH: 2000 },
  exclusions: { ITEM_MAX_LENGTH: 80, MAX_ITEMS: 50 },
  idealCustomer: { MAX_LENGTH: 500 },
  industry: { MAX_LENGTH: 100 },
  keyFeatures: { ITEM_MAX_LENGTH: 160, MAX_ITEMS: 10 },
  keywords: { ITEM_MAX_LENGTH: 80, MAX_ITEMS: 10, MAX_WORDS: 8 },
  keywordSuggestions: { MAX_ITEMS: 40 },
  messageTemplate: { MAX_LENGTH: 1000, SUBJECT_MAX_LENGTH: 100 },
  name: { MAX_LENGTH: 80 },
  offer: { MAX_LENGTH: 300 },
  painPoints: { ITEM_MAX_LENGTH: 160, MAX_ITEMS: 10 },
  sentText: { MAX_LENGTH: 5000 },
  socialProof: { ITEM_MAX_LENGTH: 160, MAX_ITEMS: 10 },
  targetIndustries: { MAX_ITEMS: industries.length },
  targetLocations: { MAX_ITEMS: 20 },
  targetTitles: { ITEM_MAX_LENGTH: 80, MAX_ITEMS: 10 },
  voice: { MAX_LENGTH: 200 },
  website: { MAX_LENGTH: 2048 },
} as const;

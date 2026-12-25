import type { BuyingEvent } from "@huglead/storage-values";

export const defaultTrackedEvents: readonly BuyingEvent[] = ["funding"];

export const productLimits = {
  description: { MAX_LENGTH: 2000 },
  exclusions: { ITEM_MAX_LENGTH: 80, MAX_ITEMS: 50 },
  idealCustomer: { MAX_LENGTH: 500 },
  industry: { MAX_LENGTH: 100 },
  keyFeatures: { ITEM_MAX_LENGTH: 160, MAX_ITEMS: 10 },
  name: { MAX_LENGTH: 80 },
  offer: { MAX_LENGTH: 300 },
  painPoints: { ITEM_MAX_LENGTH: 160, MAX_ITEMS: 10 },
  socialProof: { ITEM_MAX_LENGTH: 160, MAX_ITEMS: 10 },
  voice: { MAX_LENGTH: 200 },
  website: { MAX_LENGTH: 2048 },
} as const;

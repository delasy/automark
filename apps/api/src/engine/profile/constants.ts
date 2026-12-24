import { time } from "@huglead/shared/constants";

export const profileConstants = {
  model: "anthropic/claude-sonnet-5.6",
  modelMaxTokens: 16_000,
  modelTimeoutMs: time.TWO_MINUTES,
  buildStalledAfterMs: time.TEN_MINUTES,
  checkAgainSeconds: time.ONE_MINUTE / time.ONE_SECOND,
  websiteMaxLength: 2048,
  descriptionMaxLength: 2000,
  pageTextMaxLength: 20_000,
  nameMaxLength: 80,
  offerMaxLength: 300,
  idealCustomerMaxLength: 500,
  voiceMaxLength: 200,
  painPointMaxLength: 160,
  maxPainPoints: 8,
  maxCompetitors: 3,
  templateTextMaxLength: { reply: 280, direct: 300, email: 1000 },
  templateInstructionsMaxLength: 500,
} as const;

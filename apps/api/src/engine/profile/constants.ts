import { time } from "@huglead/shared/constants";

export const profileConstants = {
  model: "anthropic/claude-sonnet-5.6",
  modelMaxTokens: 16_000,
  modelTimeoutMs: time.TWO_MINUTES,
  buildStalledAfterMs: time.TEN_MINUTES,
  firstSearchesMs: time.FIVE_MINUTES,
  leadGoal: 10,
  searchRounds: 3,
  roundPauseSeconds: time.TWO_MINUTES / time.ONE_SECOND,
  checkAgainSeconds: time.ONE_MINUTE / time.ONE_SECOND,
  pageTextMaxLength: 20_000,
  maxPainPoints: 8,
  maxCompetitors: 3,
  templateTextMaxLength: { reply: 280, direct: 300, email: 1000 },
  templateInstructionsMaxLength: 500,
  phraseMaxLength: 100,
  minPhraseTerms: 2,
  maxPhraseTerms: 8,
  searchMix: { reddit: 8, x: 8, linkedin: 5, web: 5, competitor: 3, followers: 3 },
  trackingLimits: { reddit: 16, x: 16, linkedin: 10, competitor: 6 },
} as const;

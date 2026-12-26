import { leadPreview, time } from "@huglead/shared/constants";

export const previewConstants = {
  dayBudgetMicros: 15_000_000,
  runCapMicros: 500_000,
  setupCapMicros: 300_000,
  setupTimeoutMs: 25 * time.ONE_SECOND,
  budgetDayMs: time.ONE_DAY,
  windowMs: leadPreview.WINDOW_MS,
  countedSince: new Date(0),
  unansweredSetupMs: time.ONE_DAY,
  searchMs: leadPreview.SEARCH_MS,
  finishGradingMs: 45 * time.ONE_SECOND,
  lookUpLeadMs: time.ONE_MINUTE,
  leastSearchMs: time.THIRTY_SECONDS,
  leastStartMicros: 150_000,
  leadGoal: leadPreview.LEAD_GOAL,
  searchMix: { reddit: 4, x: 3, linkedin: 2, web: 0, competitor: 0, followers: 0 },
  busyRetrySeconds: time.TEN_SECONDS / time.ONE_SECOND,
  busyTries: 4,
  paidOnboardingsPerTick: 20,
  paidBuildRestarts: { count: 3, lifetimeMs: time.ONE_DAY },
  setupRetries: { count: 5, lifetimeMs: time.ONE_DAY },
  profileRequest: { maxTokens: 6000, reasoningEffort: "low" },
  dailyCounts: {
    companySearch: { perIpAddress: 120, perPerson: 40 },
    keywordIdeas: { perIpAddress: 20, perPerson: 5 },
    profileDraft: { perIpAddress: 20, perPerson: 5 },
    targetingDraft: { perIpAddress: 20, perPerson: 5 },
  },
  places: {
    analysesPerIpAddress: { count: 10, lifetimeMs: time.ONE_DAY },
    analysesPerPerson: { count: 3, lifetimeMs: time.ONE_DAY },
    customersPerIpAddress: { count: 15, lifetimeMs: time.ONE_DAY },
    customersPerPerson: { count: 5, lifetimeMs: time.ONE_DAY },
    previewsPerIpAddress: { count: 5, lifetimeMs: time.ONE_DAY },
    previewsPerPayingOwner: { count: 2, lifetimeMs: time.THIRTY_DAYS },
    previewsPerPerson: { count: 1, lifetimeMs: time.ONE_YEAR },
    previewsPerWebsite: { count: 2, lifetimeMs: time.THIRTY_DAYS },
  },
} as const;

export function previewStartOf(previewEndsAt: Date): Date {
  return new Date(previewEndsAt.getTime() - previewConstants.windowMs);
}

export function searchingPreviewEndsAfter(now: Date): Date {
  return new Date(now.getTime() + previewConstants.windowMs - previewConstants.searchMs);
}

export function isPreviewSearching(previewEndsAt: Date | null, now: Date): boolean {
  return previewEndsAt !== null && previewEndsAt > searchingPreviewEndsAfter(now);
}

export function hasTimeToSearch(previewEndsAt: Date | null, now: Date): boolean {
  const lastStart = searchingPreviewEndsAfter(now).getTime() + previewConstants.leastSearchMs;
  return previewEndsAt !== null && previewEndsAt.getTime() > lastStart;
}

export function budgetDayStart(now: Date): Date {
  return new Date(now.getTime() - previewConstants.budgetDayMs);
}

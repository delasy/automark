import { time } from "@huglead/shared/constants";

export const engineConstants = {
  defaultIntervalMinutes: { reddit: 180, x: 180, linkedin: 1440, web: 1440 },
  fastestIntervalMinutes: { reddit: 60, x: 60, linkedin: 360, web: 1440 },
  intervalStepsMinutes: [1440, 360, 180, 60],
  speedUpWithinRuns: 5,
  slowDownAfterRuns: 10,
  firstLookBackMs: time.ONE_WEEK,
  pollOverlapMs: time.ONE_HOUR,
  signalMaxAgeMs: 2 * time.ONE_WEEK,
  signalTextMaxLength: 4000,
  graderModel: "deepseek/deepseek-v4.1-flash-1214",
  leadScoreThreshold: 70,
  scoreWeights: { intent: 0.6, fit: 0.4 },
  whyNowMaxLength: 140,
  gradeExamplesPerOutcome: 10,
  lowGradeRetentionMs: time.THIRTY_DAYS,
  dropQueryAfterMs: time.ONE_WEEK,
  personRefreshMs: 3 * time.THIRTY_DAYS,
  personMatchThreshold: 80,
  dueQueriesPerTick: 500,
  monitorStopsPerTick: 20,
} as const;

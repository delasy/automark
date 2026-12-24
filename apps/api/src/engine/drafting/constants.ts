import { time } from "@huglead/shared/constants";

export const draftingConstants = {
  writerModel: "anthropic/claude-sonnet-5.6",
  writerMaxTokens: 8000,
  writerTimeoutMs: time.ONE_MINUTE,
  writerTries: 2,
  replyMaxLength: { reddit: 1000, x: 280, linkedin: 1000 },
  directMaxLength: { reddit: 1000, x: 1000, linkedin: 200 },
  unaddressedDirectMaxLength: 200,
  emailMaxLength: 2000,
  subjectMaxLength: 100,
  channelReasonMaxLength: 140,
  copiedWordsInARow: 8,
} as const;

export const templatePlaceholders = {
  first_name: "the person's first name",
  signal: "what the person said or did, in a few words",
  offer: "what the product offers, in one short clause",
} as const;

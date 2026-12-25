import { time } from "@huglead/shared/constants";

export const draftingConstants = {
  writerModel: "anthropic/claude-sonnet-5.6",
  writerMaxTokens: 4000,
  writerTimeoutMs: time.ONE_MINUTE,
  writerTries: 2,
  writerPlaces: 8,
  writerPlaceMs: 3 * time.ONE_MINUTE,
  placeWaitSeconds: 20,
  longestPlaceWaitSeconds: time.FIVE_MINUTES / time.ONE_SECOND,
  maxPlaceWaits: 60,
  replyMaxLength: { reddit: 1000, x: 280, linkedin: 1000 },
  directMaxLength: { reddit: 1000, x: 1000, linkedin: 200 },
  unaddressedDirectMaxLength: 200,
  emailMaxLength: 2000,
  untemplatedMaxLength: { reply: 400, direct: 400, email: 900 },
  subjectMaxLength: 100,
  channelReasonMaxLength: 140,
  copiedWordsInARow: 8,
  templateMaxLength: { reply: 1000, direct: 1000, email: 2000 },
  instructionsMaxLength: 1000,
  templateWriteTries: 3,
  checkedLeads: 500,
  owedAtOnce: 100,
  owedSecondsApart: 6,
  previewCandidates: 25,
  previewTimeoutMs: 15 * time.ONE_SECOND,
  previewJobDelaySeconds: time.ONE_MINUTE / time.ONE_SECOND,
} as const;

export const templatePlaceholders = {
  first_name: "the person's first name",
  signal: "what the person said or did, in a few words",
  offer: "what the product offers, in one short clause",
} as const;

export const placeholderPattern = new RegExp(
  `\\{(?:${Object.keys(templatePlaceholders).join("|")})\\}`,
  "g",
);

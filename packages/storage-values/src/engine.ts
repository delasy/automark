import * as z from "zod";

export const SignalSourceSchema = z.enum(["reddit", "x", "linkedin", "web"]);
export type SignalSource = z.infer<typeof SignalSourceSchema>;
export const SignalSource = SignalSourceSchema.enum;

export const SignalKindSchema = z.enum([
  "asking",
  "complaining",
  "describing",
  "engaging",
  "engaging_own",
  "hiring",
  "funding",
  "launch",
  "job_change",
]);
export type SignalKind = z.infer<typeof SignalKindSchema>;
export const SignalKind = SignalKindSchema.enum;

export const BuyingEventSchema = z.enum([
  "job_change",
  "decision_maker",
  "funding",
  "job_opening",
  "hiring_surge",
]);
export type BuyingEvent = z.infer<typeof BuyingEventSchema>;
export const BuyingEvent = BuyingEventSchema.enum;

export const SignalQueryStatusSchema = z.enum(["active", "stopped"]);
export type SignalQueryStatus = z.infer<typeof SignalQueryStatusSchema>;
export const SignalQueryStatus = SignalQueryStatusSchema.enum;

export const ProductStatusSchema = z.enum(["building", "needs_description", "ready", "paused"]);
export type ProductStatus = z.infer<typeof ProductStatusSchema>;
export const ProductStatus = ProductStatusSchema.enum;

export const ProductQueryOriginSchema = z.enum(["planned", "keyword", "competitor", "own"]);
export type ProductQueryOrigin = z.infer<typeof ProductQueryOriginSchema>;
export const ProductQueryOrigin = ProductQueryOriginSchema.enum;

export const LeadStatusSchema = z.enum([
  "new",
  "ready",
  "contacted",
  "replied",
  "meeting",
  "won",
  "rejected",
  "hidden",
]);
export type LeadStatus = z.infer<typeof LeadStatusSchema>;
export const LeadStatus = LeadStatusSchema.enum;
export const foundLeadStatuses: readonly LeadStatus[] = LeadStatusSchema.exclude([
  "rejected",
  "hidden",
]).options;

export const RejectionCodeSchema = z.enum(["wrong_role", "wrong_industry", "wrong_location"]);
export type RejectionCode = z.infer<typeof RejectionCodeSchema>;
export const RejectionCode = RejectionCodeSchema.enum;

export const LeadEventTypeSchema = z.enum([
  "created",
  "ready",
  "contacted",
  "replied",
  "meeting",
  "won",
  "rejected",
  "note",
]);
export type LeadEventType = z.infer<typeof LeadEventTypeSchema>;
export const LeadEventType = LeadEventTypeSchema.enum;

export const MessageChannelSchema = z.enum(["reply", "direct", "email"]);
export type MessageChannel = z.infer<typeof MessageChannelSchema>;
export const MessageChannel = MessageChannelSchema.enum;

export const UsageProviderSchema = z.enum([
  "context_dev",
  "socialdata",
  "treg",
  "apify",
  "openrouter",
]);
export type UsageProvider = z.infer<typeof UsageProviderSchema>;
export const UsageProvider = UsageProviderSchema.enum;

const XHandleSchema = z.string().regex(/^\w+$/);

export const SignalQuerySpecSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("phrase"),
    phrase: z
      .string()
      .trim()
      .max(200)
      .regex(/[\p{L}\p{N}]/u),
  }),
  z.object({ type: z.literal("competitor"), domain: z.string().min(1), linkedinUrl: z.url() }),
  z.object({ type: z.literal("followers"), domain: z.string().min(1), xHandle: XHandleSchema }),
  z.object({
    type: z.literal("people"),
    productId: z.string().min(1),
    event: BuyingEventSchema.extract(["job_change", "decision_maker"]),
    titles: z.array(z.string().min(1)),
    industries: z.array(z.string().min(1)),
    companySizes: z.array(z.string().min(1)),
    locations: z.array(z.string().min(1)),
  }),
  z.object({
    type: z.literal("jobs"),
    productId: z.string().min(1),
    search: z.string().min(1),
    location: z.string().min(1).nullable(),
  }),
  z.object({
    type: z.literal("own_posts"),
    productId: z.string().min(1),
    linkedinUrl: z.url(),
  }),
  z.object({
    type: z.literal("own_mentions"),
    productId: z.string().min(1),
    xHandle: XHandleSchema,
  }),
  z.object({
    type: z.literal("own_followers"),
    productId: z.string().min(1),
    xHandle: XHandleSchema,
  }),
  z.object({
    type: z.literal("own_page_followers"),
    productId: z.string().min(1),
    linkedinUrl: z.url(),
  }),
]);
export type SignalQuerySpec = z.infer<typeof SignalQuerySpecSchema>;

export const ProductCompetitorSchema = z.object({
  name: z.string().min(1),
  domain: z.string().min(1).nullable(),
  linkedinUrl: z.url().nullable(),
  xHandle: XHandleSchema.nullable().default(null),
});
export type ProductCompetitor = z.infer<typeof ProductCompetitorSchema>;

export const CampaignGoalSchema = z.enum(["conversations", "meetings"]);
export type CampaignGoal = z.infer<typeof CampaignGoalSchema>;
export const CampaignGoal = CampaignGoalSchema.enum;

export const MessageToneSchema = z.enum(["professional", "conversational", "direct"]);
export type MessageTone = z.infer<typeof MessageToneSchema>;

export const MessageModeSchema = z.enum(["ai", "template"]);
export type MessageMode = z.infer<typeof MessageModeSchema>;
export const MessageMode = MessageModeSchema.enum;

const accountShape = {
  companyLinkedinUrl: z.url().nullable().default(null),
  companyXHandle: XHandleSchema.nullable().default(null),
  personalLinkedinUrl: z.url().nullable().default(null),
  personalXHandle: XHandleSchema.nullable().default(null),
};

const OwnAccountNameSchema = z.object(accountShape).keyof();
export type OwnAccountName = z.infer<typeof OwnAccountNameSchema>;
export const ownAccountNames = OwnAccountNameSchema.options;

export const OwnAccountsSchema = z.object({
  ...accountShape,
  confirmed: z.array(OwnAccountNameSchema).default([]),
});
export type OwnAccounts = z.infer<typeof OwnAccountsSchema>;

export const LeadMessageSchema = z.object({
  subject: z.string().nullable(),
  text: z.string().min(1),
  templateVersion: z.int().positive(),
});
export type LeadMessage = z.infer<typeof LeadMessageSchema>;

export const LeadMessagesSchema = z.partialRecord(MessageChannelSchema, LeadMessageSchema);
export type LeadMessages = z.infer<typeof LeadMessagesSchema>;

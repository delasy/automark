import {
  LeadStatusSchema,
  MessageChannelSchema,
  RejectionCodeSchema,
  SignalKindSchema,
  SignalSourceSchema,
} from "@huglead/storage-values";
import * as z from "zod";
import { productLimits } from "../constants/product.constant.js";
import { templateVariables } from "../constants/template-variable.constant.js";
import { visibleTextSchema } from "../validators/visible-text.validator.js";

export { foundLeadStatuses, LeadStatusSchema, RejectionCodeSchema } from "@huglead/storage-values";
export type {
  LeadStatus,
  MessageChannel,
  RejectionCode,
  SignalKind,
  SignalSource,
} from "@huglead/storage-values";

export const LeadActivitySchema = z.enum([
  "not_described",
  "needs_description",
  "reading_website",
  "searching",
  "watching",
  "paused",
]);

export type LeadActivity = z.infer<typeof LeadActivitySchema>;

const SetupIssueSchema = z.enum(["delayed", "unreadable_website"]);

export type SetupIssue = z.infer<typeof SetupIssueSchema>;

const LeadHeadSchema = z.object({
  id: z.uuid(),
  status: LeadStatusSchema,
  score: z.int(),
  foundAt: z.iso.datetime(),
  name: z.string(),
  role: z.string().nullable(),
  company: z.string().nullable(),
  lacksContact: z.boolean(),
  whyNow: z.string().nullable(),
  rejectionCode: RejectionCodeSchema.nullable(),
});

export type LeadHeadDto = z.infer<typeof LeadHeadSchema>;

const LeadSummarySchema = LeadHeadSchema.extend({
  lacksMessage: z.boolean(),
  signal: z.object({ kind: SignalKindSchema, source: SignalSourceSchema }).nullable(),
  signalCount: z.int().nonnegative(),
});

export type LeadSummaryDto = z.infer<typeof LeadSummarySchema>;

const PreviewLeadSchema = LeadSummarySchema.extend({
  industry: z.string().nullable(),
  location: z.string().nullable(),
});

export type PreviewLeadDto = z.infer<typeof PreviewLeadSchema>;

export const LeadPreviewSchema = z.object({
  status: z.enum(["searching", "done", "failed"]),
  leads: z.array(PreviewLeadSchema),
  posts: z.object({ found: z.int().nonnegative(), read: z.int().nonnegative() }),
  retryAt: z.iso.datetime().nullable(),
  searches: z.object({
    done: z.int().nonnegative(),
    planning: z.boolean(),
    sources: z.array(SignalSourceSchema),
    total: z.int().nonnegative(),
  }),
});

export type LeadPreviewDto = z.infer<typeof LeadPreviewSchema>;

export const LeadPreviewResponseSchema = z.object({
  success: z.literal(true),
  data: LeadPreviewSchema.nullable(),
});

export type LeadPreviewResponse = z.infer<typeof LeadPreviewResponseSchema>;

const LeadPreviewStartSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("started") }),
  z.object({
    status: z.literal("refused"),
    reason: z.enum(["limit_reached", "not_allowed", "not_ready"]),
  }),
]);

export type LeadPreviewStartDto = z.infer<typeof LeadPreviewStartSchema>;

export const LeadPreviewStartResponseSchema = z.object({
  success: z.literal(true),
  data: LeadPreviewStartSchema,
});

export type LeadPreviewStartResponse = z.infer<typeof LeadPreviewStartResponseSchema>;

const LeadListSchema = z.object({
  activity: LeadActivitySchema,
  setupIssue: SetupIssueSchema.nullable(),
  counts: z.record(LeadStatusSchema, z.int().nonnegative()),
  leads: z.array(LeadSummarySchema),
  page: z.int().positive(),
  pageSize: z.int().positive(),
  total: z.int().nonnegative(),
});

export type LeadListDto = z.infer<typeof LeadListSchema>;

export const LeadListResponseSchema = z.object({
  success: z.literal(true),
  data: LeadListSchema,
});

export type LeadListResponse = z.infer<typeof LeadListResponseSchema>;

export const LeadCountResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({ count: z.int().nonnegative() }),
});

export type LeadCountResponse = z.infer<typeof LeadCountResponseSchema>;

const LeadSignalSchema = z.object({
  id: z.uuid(),
  kind: SignalKindSchema,
  source: SignalSourceSchema,
  postedAt: z.iso.datetime(),
  text: z.string().nullable(),
  url: z.url().nullable(),
  whyNow: z.string().nullable(),
});

export type LeadSignalDto = z.infer<typeof LeadSignalSchema>;

export const LeadMessageSchema = z.object({
  channel: MessageChannelSchema,
  sendTo: z.string().nullable(),
  sent: z.boolean(),
  subject: z.string().nullable(),
  text: z.string(),
});

export type LeadMessageDto = z.infer<typeof LeadMessageSchema>;

export const TemplateVariableSchema = z.enum(templateVariables);

export const TemplateIssueSchema = z.object({
  missing: z.array(TemplateVariableSchema),
  tooLong: z.array(
    z.object({
      channel: MessageChannelSchema,
      length: z.int().positive(),
      maxLength: z.int().positive(),
    }),
  ),
});

export type TemplateIssueDto = z.infer<typeof TemplateIssueSchema>;

const LeadDetailsSchema = LeadHeadSchema.extend({
  companyIndustry: z.string().nullable(),
  companyLocation: z.string().nullable(),
  companySize: z.string().nullable(),
  companyWebsite: z.string().nullable(),
  location: z.string().nullable(),
  messages: z.array(LeadMessageSchema),
  profileUrl: z.url().nullable(),
  signals: z.array(LeadSignalSchema),
  templateIssue: TemplateIssueSchema.nullable(),
});

export type LeadDetailsDto = z.infer<typeof LeadDetailsSchema>;

export const LeadResponseSchema = z.object({
  success: z.literal(true),
  data: LeadDetailsSchema,
});

export type LeadResponse = z.infer<typeof LeadResponseSchema>;

export const RejectLeadSchema = z.object({ reason: RejectionCodeSchema.nullable() });

export const MarkLeadSentSchema = z.object({
  channel: MessageChannelSchema.optional().describe("Where it was sent, left out when unknown"),
  text: visibleTextSchema(productLimits.sentText.MAX_LENGTH)
    .optional()
    .describe("The text that was sent, left out when unknown"),
});

export type MarkLeadSentBody = z.infer<typeof MarkLeadSentSchema>;

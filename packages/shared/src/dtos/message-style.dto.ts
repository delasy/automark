import { MessageModeSchema, SignalSourceSchema } from "@huglead/storage-values";
import * as z from "zod";
import { LeadMessageSchema, TemplateIssueSchema, TemplateVariableSchema } from "./lead.dto.js";

export type { MessageMode } from "@huglead/storage-values";

const LeadCountSchema = z.int().nonnegative();

const MessageStyleSchema = z.object({
  mode: MessageModeSchema,
  subject: z.string().nullable(),
  text: z.string().nullable(),
  senderName: z.string().nullable(),
  checkedLeads: LeadCountSchema,
  knownFor: z.record(TemplateVariableSchema, LeadCountSchema),
  unsentLeads: LeadCountSchema,
  unwrittenLeads: LeadCountSchema,
});

export type MessageStyleDto = z.infer<typeof MessageStyleSchema>;

export const MessageStyleResponseSchema = z.object({
  success: z.literal(true),
  data: MessageStyleSchema,
});

export type MessageStyleResponse = z.infer<typeof MessageStyleResponseSchema>;

const PreviewChoiceSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  source: SignalSourceSchema.nullable(),
  isReached: z.boolean(),
});

export type PreviewChoiceDto = z.infer<typeof PreviewChoiceSchema>;

const MessagePreviewSchema = z.object({
  checkedLeads: LeadCountSchema,
  reachedLeads: LeadCountSchema,
  tooLongLeads: LeadCountSchema,
  missing: z.array(z.object({ leads: z.int().positive(), variable: TemplateVariableSchema })),
  choices: z.array(PreviewChoiceSchema),
  lead: z
    .object({
      id: z.uuid(),
      isDisclosureAdded: z.boolean(),
      messages: z.array(LeadMessageSchema),
      templateIssue: TemplateIssueSchema.nullable(),
    })
    .nullable(),
});

export type MessagePreviewDto = z.infer<typeof MessagePreviewSchema>;

export const MessagePreviewResponseSchema = z.object({
  success: z.literal(true),
  data: MessagePreviewSchema,
});

export type MessagePreviewResponse = z.infer<typeof MessagePreviewResponseSchema>;

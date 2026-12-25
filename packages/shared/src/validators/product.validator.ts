import {
  BuyingEventSchema,
  CampaignGoalSchema,
  MessageToneSchema,
  type OwnAccounts,
} from "@huglead/storage-values";
import * as z from "zod";
import { productLimits } from "../constants/product.constant.js";
import { onboardingSteps } from "../constants/route.constant.js";
import { linkedinCompanyUrl, linkedinProfileUrl, xHandle } from "../utils/own-account.util.js";
import { visibleTextListSchema, visibleTextSchema } from "./visible-text.validator.js";

export const SaveOnboardingStepBodySchema = z.object({ step: z.enum(onboardingSteps) });

export type SaveOnboardingStepBody = z.infer<typeof SaveOnboardingStepBodySchema>;

const WebsiteSchema = z.string().trim().min(1).max(productLimits.website.MAX_LENGTH);

export const StartAnalysisBodySchema = z.object({ website: WebsiteSchema });

export type StartAnalysisBody = z.infer<typeof StartAnalysisBodySchema>;

export const StartManualProfileBodySchema = z.object({
  website: WebsiteSchema.nullable()
    .optional()
    .describe("The website to keep with the profile, null for none. Omit it to change nothing."),
});

export type StartManualProfileBody = z.infer<typeof StartManualProfileBodySchema>;

type ReadAccount = (text: string) => string | null;

function accountSchema(read: ReadAccount, problem: string) {
  return z
    .string()
    .trim()
    .max(productLimits.account.MAX_LENGTH)
    .transform((text, context) => {
      const account = read(text);

      if (account === null) {
        context.addIssue({ code: "custom", message: problem });
        return z.NEVER;
      }

      return account;
    });
}

export const ownAccountSchemas = {
  companyLinkedinUrl: accountSchema(
    linkedinCompanyUrl,
    "Use a company page, such as linkedin.com/company/acme",
  ),
  companyXHandle: accountSchema(xHandle, "Use a handle, such as @acme"),
  personalLinkedinUrl: accountSchema(
    linkedinProfileUrl,
    "Use a profile, such as linkedin.com/in/jane-doe",
  ),
  personalXHandle: accountSchema(xHandle, "Use a handle, such as @janedoe"),
} as const satisfies Record<keyof OwnAccounts, z.ZodType<string, string>>;

const UpdateOwnAccountsSchema = z.object({
  companyLinkedinUrl: ownAccountSchemas.companyLinkedinUrl.nullable(),
  companyXHandle: ownAccountSchemas.companyXHandle.nullable(),
  personalLinkedinUrl: ownAccountSchemas.personalLinkedinUrl.nullable(),
  personalXHandle: ownAccountSchemas.personalXHandle.nullable(),
});

export const UpdateProductBodySchema = z
  .object({
    name: visibleTextSchema(productLimits.name.MAX_LENGTH).optional(),
    website: WebsiteSchema.nullable().optional(),
    description: visibleTextSchema(productLimits.description.MAX_LENGTH).nullable().optional(),
    offer: visibleTextSchema(productLimits.offer.MAX_LENGTH).optional(),
    idealCustomer: visibleTextSchema(productLimits.idealCustomer.MAX_LENGTH).optional(),
    voice: visibleTextSchema(productLimits.voice.MAX_LENGTH).optional(),
    painPoints: visibleTextListSchema(productLimits.painPoints).optional(),
    exclusions: visibleTextListSchema(productLimits.exclusions).optional(),
    industry: visibleTextSchema(productLimits.industry.MAX_LENGTH).nullable().optional(),
    keyFeatures: visibleTextListSchema(productLimits.keyFeatures).optional(),
    socialProof: visibleTextListSchema(productLimits.socialProof).optional(),
    campaignGoal: CampaignGoalSchema.optional(),
    tone: MessageToneSchema.optional(),
    ownAccounts: UpdateOwnAccountsSchema.optional(),
    trackedEvents: z
      .array(BuyingEventSchema)
      .max(BuyingEventSchema.options.length)
      .transform((events) => BuyingEventSchema.options.filter((event) => events.includes(event)))
      .optional(),
  })
  .refine((changes) => Object.values(changes).some((value) => value !== undefined), {
    error: "Provide at least one field to update",
  });

export type UpdateProductBody = z.infer<typeof UpdateProductBodySchema>;

export const SeedProductE2eBodySchema = z.object({
  state: z.enum(["analyzed", "analyzing", "failed", "finished"]),
});

export type SeedProductE2eBody = z.infer<typeof SeedProductE2eBodySchema>;

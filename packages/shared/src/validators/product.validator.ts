import {
  BuyingEventSchema,
  CampaignGoalSchema,
  MessageToneSchema,
  type OwnAccounts,
} from "@huglead/storage-values";
import * as z from "zod";
import { industries, productLimits } from "../constants/product.constant.js";
import { onboardingSteps } from "../constants/route.constant.js";
import { companySizes, companyTypes, targetLocations } from "../constants/targeting.constant.js";
import {
  linkedinCompanyUrl,
  linkedinProfileUrl,
  publicHostName,
  xHandle,
} from "../utils/own-account.util.js";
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

const CompetitorSchema = z.object({
  name: visibleTextSchema(productLimits.name.MAX_LENGTH),
  domain: accountSchema(publicHostName, "Use a website, such as acme.com").nullable(),
  linkedinUrl: ownAccountSchemas.companyLinkedinUrl.nullable(),
  xHandle: ownAccountSchemas.companyXHandle.nullable(),
});

function hasNoRepeat(addresses: readonly (string | null)[]): boolean {
  const known = addresses.filter((address) => address !== null);
  return new Set(known).size === known.length;
}

const CompetitorsSchema = z
  .array(CompetitorSchema)
  .max(productLimits.competitors.MAX_ITEMS)
  .refine(
    (competitors) =>
      hasNoRepeat(competitors.map(({ domain }) => domain)) &&
      hasNoRepeat(competitors.map(({ linkedinUrl }) => linkedinUrl)),
    "Name each competitor once",
  );

const KEYWORD_WORDS = /[\p{L}\p{N}][\p{L}\p{M}\p{N}+#'\u2018\u2019]*/gu;

function isKeyword(text: string): boolean {
  const { length } = [...text.matchAll(KEYWORD_WORDS)];
  return length > 0 && length <= productLimits.keywords.MAX_WORDS;
}

const KeywordsSchema = visibleTextListSchema(productLimits.keywords).refine(
  (keywords) => keywords.every(isKeyword),
  `Use 1 to ${String(productLimits.keywords.MAX_WORDS)} words for a keyword`,
);

function choicesSchema<Choice extends string>(
  choices: readonly Choice[],
  maxItems: number = choices.length,
) {
  return z
    .array(z.enum(choices, "Choose from the list"))
    .max(maxItems)
    .transform((chosen) => {
      const known: ReadonlySet<string> = new Set(chosen);
      return choices.filter((choice) => known.has(choice));
    });
}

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
    competitors: CompetitorsSchema.optional(),
    industry: visibleTextSchema(productLimits.industry.MAX_LENGTH).nullable().optional(),
    keyFeatures: visibleTextListSchema(productLimits.keyFeatures).optional(),
    socialProof: visibleTextListSchema(productLimits.socialProof).optional(),
    campaignGoal: CampaignGoalSchema.optional(),
    tone: MessageToneSchema.optional(),
    ownAccounts: UpdateOwnAccountsSchema.optional(),
    trackedEvents: choicesSchema(BuyingEventSchema.options).optional(),
    targetTitles: visibleTextListSchema(productLimits.targetTitles).optional(),
    targetIndustries: choicesSchema(
      industries,
      productLimits.targetIndustries.MAX_ITEMS,
    ).optional(),
    targetLocations: choicesSchema(
      targetLocations,
      productLimits.targetLocations.MAX_ITEMS,
    ).optional(),
    targetCompanyTypes: choicesSchema(companyTypes).optional(),
    targetCompanySizes: choicesSchema(companySizes).optional(),
    keywords: KeywordsSchema.optional(),
  })
  .refine((changes) => Object.values(changes).some((value) => value !== undefined), {
    error: "Provide at least one field to update",
  });

export type UpdateProductBody = z.infer<typeof UpdateProductBodySchema>;

export const SeedProductE2eBodySchema = z.object({
  state: z.enum(["analyzed", "analyzing", "failed", "finished", "targeted"]),
});

export type SeedProductE2eBody = z.infer<typeof SeedProductE2eBodySchema>;

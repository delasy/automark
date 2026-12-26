import type { Product } from "@huglead/db";
import {
  BuyingEventSchema,
  CampaignGoalSchema,
  MessageToneSchema,
  OwnAccountsSchema,
  ProductCompetitorSchema,
  ProductStatusSchema,
} from "@huglead/storage-values";
import * as z from "zod";
import { leadPreview } from "../constants/lead-preview.constant.js";
import { defaultTrackedEvents } from "../constants/product.constant.js";
import { onboardingSteps } from "../constants/route.constant.js";
import type { SetupIssue } from "./lead.dto.js";

export type {
  CampaignGoal,
  MessageTone,
  OwnAccountName,
  OwnAccounts,
} from "@huglead/storage-values";
export { CampaignGoalSchema, MessageToneSchema };

const StoredOnboardingStepSchema = z.enum(onboardingSteps).nullable();
const StoredCampaignGoalSchema = CampaignGoalSchema.nullable();
const StoredToneSchema = MessageToneSchema.nullable();

export const ProductSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  website: z.url().nullable(),
  status: ProductStatusSchema,
  isSetupDelayed: z.boolean(),
  isWebsiteUnread: z.boolean(),
  description: z.string().nullable(),
  offer: z.string(),
  idealCustomer: z.string(),
  voice: z.string(),
  painPoints: z.array(z.string()),
  exclusions: z.array(z.string()),
  competitors: z.array(ProductCompetitorSchema),
  industry: z.string().nullable(),
  keyFeatures: z.array(z.string()),
  socialProof: z.array(z.string()),
  campaignGoal: StoredCampaignGoalSchema,
  tone: StoredToneSchema,
  ownAccounts: OwnAccountsSchema,
  onboardingStep: StoredOnboardingStepSchema,
  preview: z.enum(["planning", "started"]).nullable(),
  trackedEvents: z.array(BuyingEventSchema),
  targetTitles: z.array(z.string()),
  targetIndustries: z.array(z.string()),
  targetLocations: z.array(z.string()),
  targetCompanyTypes: z.array(z.string()),
  targetCompanySizes: z.array(z.string()),
  keywords: z.array(z.string()),
  keywordSuggestions: z.array(z.string()),
  createdAt: z.string(),
});

export type ProductDto = z.infer<typeof ProductSchema>;

export const ProductResponseSchema = z.object({
  success: z.literal(true),
  data: ProductSchema,
});

export type ProductResponse = z.infer<typeof ProductResponseSchema>;

export const OrganizationProductResponseSchema = z.object({
  success: z.literal(true),
  data: ProductSchema.nullable(),
});

export type OrganizationProductResponse = z.infer<typeof OrganizationProductResponseSchema>;

export const ProductAnalysisSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("started"), product: ProductSchema }),
  z.object({
    status: z.literal("refused"),
    reason: z.enum(["limit_reached", "not_allowed", "not_found", "not_public", "not_ready"]),
  }),
]);

export type ProductAnalysisDto = z.infer<typeof ProductAnalysisSchema>;

export const ProductAnalysisResponseSchema = z.object({
  success: z.literal(true),
  data: ProductAnalysisSchema,
});

export type ProductAnalysisResponse = z.infer<typeof ProductAnalysisResponseSchema>;

export const CompanyMatchSchema = z.object({
  name: z.string(),
  linkedinUrl: z.url(),
  description: z.string().nullable(),
});

export type CompanyMatchDto = z.infer<typeof CompanyMatchSchema>;

const CompanyRefusalSchema = z.object({
  status: z.literal("refused"),
  reason: z.enum(["limit_reached", "not_allowed", "unavailable"]),
});

export const CompanySearchSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("found"), companies: z.array(CompanyMatchSchema) }),
  CompanyRefusalSchema,
]);

export type CompanySearchDto = z.infer<typeof CompanySearchSchema>;

export const CompanySearchResponseSchema = z.object({
  success: z.literal(true),
  data: CompanySearchSchema,
});

export type CompanySearchResponse = z.infer<typeof CompanySearchResponseSchema>;

export const CompanyXAccountSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("found"), xHandle: z.string().nullable() }),
  CompanyRefusalSchema,
]);

export type CompanyXAccountDto = z.infer<typeof CompanyXAccountSchema>;

export const CompanyXAccountResponseSchema = z.object({
  success: z.literal(true),
  data: CompanyXAccountSchema,
});

export type CompanyXAccountResponse = z.infer<typeof CompanyXAccountResponseSchema>;

export const KeywordsWithoutRoomSchema = z.array(
  z.object({ keyword: z.string(), sources: z.array(z.enum(["reddit", "x", "linkedin"])) }),
);

export type KeywordsWithoutRoomDto = z.infer<typeof KeywordsWithoutRoomSchema>;

export const KeywordsWithoutRoomResponseSchema = z.object({
  success: z.literal(true),
  data: KeywordsWithoutRoomSchema,
});

export type KeywordsWithoutRoomResponse = z.infer<typeof KeywordsWithoutRoomResponseSchema>;

export const KeywordSuggestionsSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("found"), product: ProductSchema, added: z.int().nonnegative() }),
  z.object({
    status: z.literal("refused"),
    reason: z.enum(["limit_reached", "not_allowed", "not_ready", "unavailable"]),
  }),
]);

export type KeywordSuggestionsDto = z.infer<typeof KeywordSuggestionsSchema>;

export const KeywordSuggestionsResponseSchema = z.object({
  success: z.literal(true),
  data: KeywordSuggestionsSchema,
});

export type KeywordSuggestionsResponse = z.infer<typeof KeywordSuggestionsResponseSchema>;

export const SetupRetrySchema = z.object({
  status: z.enum(["finished", "limit_reached", "running", "started"]),
});

export type SetupRetryDto = z.infer<typeof SetupRetrySchema>;

export const SetupRetryResponseSchema = z.object({
  success: z.literal(true),
  data: SetupRetrySchema,
});

export type SetupRetryResponse = z.infer<typeof SetupRetryResponseSchema>;

const DraftRefusalSchema = z.object({
  status: z.literal("refused"),
  reason: z.enum(["limit_reached", "not_allowed", "not_ready", "not_understood", "unavailable"]),
});

export const ProfileDraftSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("written"),
    draft: ProductSchema.pick({ keyFeatures: true, socialProof: true }).extend({
      description: z.string(),
      fromWebsite: z.boolean(),
      industry: z.string(),
    }),
  }),
  DraftRefusalSchema,
]);

export type ProfileDraftDto = z.infer<typeof ProfileDraftSchema>;

export const ProfileDraftResponseSchema = z.object({
  success: z.literal(true),
  data: ProfileDraftSchema,
});

export type ProfileDraftResponse = z.infer<typeof ProfileDraftResponseSchema>;

export const TargetingDraftSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("written"),
    draft: ProductSchema.pick({
      targetTitles: true,
      targetIndustries: true,
      targetLocations: true,
      targetCompanyTypes: true,
      targetCompanySizes: true,
    }),
  }),
  DraftRefusalSchema,
]);

export type TargetingDraftDto = z.infer<typeof TargetingDraftSchema>;

export const TargetingDraftResponseSchema = z.object({
  success: z.literal(true),
  data: TargetingDraftSchema,
});

export type TargetingDraftResponse = z.infer<typeof TargetingDraftResponseSchema>;

export function isPlanningPreview(
  { previewEndsAt, status }: Pick<Product, "previewEndsAt" | "status">,
  now: Date = new Date(),
): boolean {
  const { SEARCH_MS, WINDOW_MS } = leadPreview;
  const searchEndsAt = (previewEndsAt?.getTime() ?? 0) - WINDOW_MS + SEARCH_MS;

  return status === "building" && now.getTime() < searchEndsAt;
}

function previewOf(product: Product): ProductDto["preview"] {
  if (product.previewEndsAt === null) {
    return null;
  }

  return isPlanningPreview(product) ? "planning" : "started";
}

export function toProductDto(product: Product, setupIssue: SetupIssue | null = null): ProductDto {
  return {
    id: product.id,
    name: product.name,
    website: product.url,
    status: product.status,
    isSetupDelayed: setupIssue === "delayed",
    isWebsiteUnread: setupIssue === "unreadable_website",
    description: product.description,
    offer: product.offer,
    idealCustomer: product.icp,
    voice: product.voice,
    painPoints: product.painPoints,
    exclusions: product.exclusions,
    competitors: product.competitors,
    industry: product.industry,
    keyFeatures: product.keyFeatures,
    socialProof: product.socialProof,
    campaignGoal: StoredCampaignGoalSchema.catch(null).parse(product.campaignGoal),
    tone: StoredToneSchema.catch(null).parse(product.tone),
    ownAccounts: product.ownAccounts,
    onboardingStep: StoredOnboardingStepSchema.catch(null).parse(product.onboardingStep),
    preview: previewOf(product),
    trackedEvents: product.trackedEvents ?? [...defaultTrackedEvents],
    targetTitles: product.targetTitles,
    targetIndustries: product.targetIndustries,
    targetLocations: product.targetLocations,
    targetCompanyTypes: product.targetCompanyTypes,
    targetCompanySizes: product.targetCompanySizes,
    keywords: product.keywords,
    keywordSuggestions: product.keywordSuggestions,
    createdAt: product.createdAt.toISOString(),
  };
}

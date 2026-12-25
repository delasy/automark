import type { Product } from "@huglead/db";
import {
  BuyingEventSchema,
  ProductCompetitorSchema,
  ProductStatusSchema,
} from "@huglead/storage-values";
import * as z from "zod";
import { defaultTrackedEvents } from "../constants/product.constant.js";
import { onboardingSteps } from "../constants/route.constant.js";

const StoredOnboardingStepSchema = z.enum(onboardingSteps).nullable();

export const ProductSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  website: z.url().nullable(),
  status: ProductStatusSchema,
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
  onboardingStep: StoredOnboardingStepSchema,
  trackedEvents: z.array(BuyingEventSchema),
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

export function toProductDto(product: Product): ProductDto {
  return {
    id: product.id,
    name: product.name,
    website: product.url,
    status: product.status,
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
    onboardingStep: StoredOnboardingStepSchema.catch(null).parse(product.onboardingStep),
    trackedEvents: product.trackedEvents ?? [...defaultTrackedEvents],
    createdAt: product.createdAt.toISOString(),
  };
}

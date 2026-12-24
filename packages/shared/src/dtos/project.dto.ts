import type { Product } from "@huglead/db";
import {
  ProductCompetitorSchema,
  ProductStatusSchema,
  TeamRoleSchema,
} from "@huglead/storage-values";
import * as z from "zod";
import type { TeamRole } from "./team.dto.js";

export const ProjectSchema = z.object({
  id: z.uuid(),
  teamId: z.uuid(),
  viewerRole: TeamRoleSchema.describe("Your role in the project's team."),
  slug: z.string(),
  name: z.string(),
  logoUrl: z.url().nullable(),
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
  createdAt: z.string(),
});

export type ProjectDto = z.infer<typeof ProjectSchema>;

export const ProjectResponseSchema = z.object({
  success: z.literal(true),
  data: ProjectSchema,
});

export type ProjectResponse = z.infer<typeof ProjectResponseSchema>;

export const ProjectListResponseSchema = z.object({
  success: z.literal(true),
  data: z.array(ProjectSchema),
});

export type ProjectListResponse = z.infer<typeof ProjectListResponseSchema>;

export function toProjectDto(product: Product, viewerRole: TeamRole): ProjectDto {
  return {
    id: product.id,
    teamId: product.teamId,
    viewerRole,
    slug: product.slug ?? product.id,
    name: product.name,
    logoUrl: null,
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
    createdAt: product.createdAt.toISOString(),
  };
}

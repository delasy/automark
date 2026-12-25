import type { Organization } from "@huglead/db";
import { OrganizationRoleSchema } from "@huglead/storage-values";
import * as z from "zod";
import {
  OrganizationAccessStateSchema,
  type OrganizationAccessStateDto,
} from "./organization-plan.dto.js";

export { OrganizationRoleSchema } from "@huglead/storage-values";

export type OrganizationRole = z.infer<typeof OrganizationRoleSchema>;

export const AssignableOrganizationRoleSchema = z.enum(["admin", "member"]);

export type AssignableOrganizationRole = z.infer<typeof AssignableOrganizationRoleSchema>;

export const OrganizationSchema = z.object({
  accessState: OrganizationAccessStateSchema.describe(
    "Whether the organization can use Huglead fully or is restricted.",
  ),
  createdAt: z.string().describe("When the organization was created."),
  id: z.uuid().describe("The organization's id."),
  logoUrl: z
    .url()
    .nullable()
    .describe("The address of the organization's logo, or null when it has none."),
  name: z.string().describe("The organization's name."),
  onboardingRequired: z
    .boolean()
    .describe("Whether the organization still has to finish signing up in the app."),
  slug: z.string().describe("The organization's slug, used in its app addresses."),
  viewerRole: OrganizationRoleSchema.describe("Your role in the organization."),
});

export type OrganizationDto = z.infer<typeof OrganizationSchema>;

export const OrganizationResponseSchema = z.object({
  success: z.literal(true),
  data: OrganizationSchema,
});

export type OrganizationResponse = z.infer<typeof OrganizationResponseSchema>;

export const OrganizationLogoResponseSchema = z.object({
  success: z.literal(true),
  data: OrganizationSchema.pick({ logoUrl: true }),
});

export type OrganizationLogoResponse = z.infer<typeof OrganizationLogoResponseSchema>;

export const OrganizationListResponseSchema = z.object({
  success: z.literal(true),
  data: z.array(OrganizationSchema),
  lastOrganizationId: z
    .uuid()
    .nullable()
    .describe(
      "The id of the listed organization the user last opened in the web app, or null when they opened none of them.",
    ),
});

export type OrganizationListResponse = z.infer<typeof OrganizationListResponseSchema>;

export const LastOrganizationResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    organization: OrganizationSchema.nullable(),
  }),
});

export type LastOrganizationResponse = z.infer<typeof LastOrganizationResponseSchema>;

export const SlugUnavailableReasonSchema = z.enum(["taken", "reserved", "invalid"]);

export type SlugUnavailableReason = z.infer<typeof SlugUnavailableReasonSchema>;

export const SlugAvailableResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    available: z.boolean(),
    reason: SlugUnavailableReasonSchema.optional(),
  }),
});

export type SlugAvailableResponse = z.infer<typeof SlugAvailableResponseSchema>;

export const OrganizationMembershipResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    member: z
      .boolean()
      .describe("Whether the current user belongs to the active organization with the slug."),
  }),
});

export type OrganizationMembershipResponse = z.infer<typeof OrganizationMembershipResponseSchema>;

export function toOrganizationDto(
  organization: Organization,
  viewerRole: OrganizationRole,
  accessState: OrganizationAccessStateDto,
  onboardingRequired: boolean,
  logoUrl: string | null,
): OrganizationDto {
  return {
    accessState,
    createdAt: organization.createdAt.toISOString(),
    id: organization.id,
    logoUrl,
    name: organization.name,
    onboardingRequired,
    slug: organization.slug,
    viewerRole,
  };
}

import * as z from "zod";
import { isReservedOrganizationSlug, organization } from "../constants/organization.constant.js";
import { productLimits } from "../constants/product.constant.js";
import { AssignableOrganizationRoleSchema } from "../dtos/organization.dto.js";
import { refineSafeName } from "./safe-name.validator.js";

export const inviteEmailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

export const organizationNameSchema = refineSafeName(
  z
    .string()
    .trim()
    .min(organization.name.MIN_LENGTH, `At least ${organization.name.MIN_LENGTH} characters`)
    .max(organization.name.MAX_LENGTH, "Name is too long"),
);

export const organizationSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(organization.slug.MIN_LENGTH, `At least ${organization.slug.MIN_LENGTH} characters`)
  .max(organization.slug.MAX_LENGTH, "Slug is too long")
  .regex(organization.slug.PATTERN, "Use lowercase letters, numbers, and single hyphens");

export function isPossibleOrganizationSlug(value: string): boolean {
  return organizationSlugSchema.safeParse(value).success && !isReservedOrganizationSlug(value);
}

const ORGANIZATION_NAME_DESCRIPTION = "The organization's display name, without < or > or a link.";

const ORGANIZATION_SLUG_DESCRIPTION =
  "The organization's handle in its Huglead page URLs. A slug another organization uses, or a reserved one, " +
  "fails the call.";

export const CreateOrganizationBodySchema = z.object({
  name: organizationNameSchema.describe(ORGANIZATION_NAME_DESCRIPTION),
  slug: organizationSlugSchema.describe(ORGANIZATION_SLUG_DESCRIPTION),
});

export type CreateOrganizationBody = z.infer<typeof CreateOrganizationBodySchema>;

export const StartOrganizationBodySchema = z.object({
  id: z
    .uuid()
    .describe("Made by the caller, so that a repeated request finds the same organization."),
  website: z
    .string()
    .trim()
    .min(1)
    .max(productLimits.website.MAX_LENGTH)
    .nullable()
    .describe("Checked before anything is created, null for no website."),
});

export type StartOrganizationBody = z.infer<typeof StartOrganizationBodySchema>;

export const UpdateOrganizationBodySchema = z
  .object({
    name: organizationNameSchema
      .optional()
      .describe(`${ORGANIZATION_NAME_DESCRIPTION} Omit it to keep the current name.`),
    slug: organizationSlugSchema
      .optional()
      .describe(
        `${ORGANIZATION_SLUG_DESCRIPTION} The organization's page URLs change with it. Omit it to keep the ` +
          "current slug.",
      ),
  })
  .refine((data) => data.name !== undefined || data.slug !== undefined, {
    error: "Provide a name or slug to update",
  });

export type UpdateOrganizationBody = z.infer<typeof UpdateOrganizationBodySchema>;

export const SlugAvailableQuerySchema = z.object({
  slug: z.string().trim().toLowerCase().min(1).max(organization.slug.MAX_LENGTH),
  excludeOrganizationId: z.uuid().optional(),
});

export type SlugAvailableQuery = z.infer<typeof SlugAvailableQuerySchema>;

export const OrganizationMembershipQuerySchema = z.object({
  slug: z.string().trim().toLowerCase().min(1).max(organization.slug.MAX_LENGTH),
});

export type OrganizationMembershipQuery = z.infer<typeof OrganizationMembershipQuerySchema>;

export const InviteMemberBodySchema = z.object({
  email: inviteEmailSchema,
  role: AssignableOrganizationRoleSchema,
});

export type InviteMemberBody = z.infer<typeof InviteMemberBodySchema>;

export const ChangeMemberRoleBodySchema = z.object({
  role: AssignableOrganizationRoleSchema,
});

export type ChangeMemberRoleBody = z.infer<typeof ChangeMemberRoleBodySchema>;

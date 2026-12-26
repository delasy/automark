import type {
  Organization,
  OrganizationRole,
  OrganizationWithViewerAccess,
  Product,
} from "@huglead/db";
import {
  ErrorResponseSchema,
  type OrganizationDto,
  type ProductAnalysisDto,
  type ProductDto,
  toOrganizationDto,
  toProductDto,
} from "@huglead/shared/dtos";
import * as z from "zod";
import { shownStatus } from "../engine/profile/build-stalled.js";
import { addRequestLineFields } from "../lib/request-timing.js";
import {
  organizationNeedsOnboarding,
  organizationPlanService,
} from "../services/organization-plan.service.js";
import { resolveViewerRole } from "../services/organization.service.js";
import type { AnalysisOutcome } from "../services/preview.service.js";
import { publicImageUrl } from "../services/public-images.service.js";

export const OrganizationIdParamsSchema = z.object({
  organizationId: z.uuid(),
});

export const OrganizationInviteParamsSchema = z.object({
  organizationId: z.uuid(),
  inviteId: z.uuid(),
});

export const OrganizationLeadParamsSchema = z.object({
  organizationId: z.uuid(),
  leadId: z.uuid(),
});

export const OrganizationMemberParamsSchema = z.object({
  organizationId: z.uuid(),
  userId: z.string().min(1),
});

export const InviteTokenParamsSchema = z.object({
  token: z.string().min(1).max(256),
});

export const invalidRequestResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description: "Invalid request",
} as const;

export const organizationNotFoundResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description: "Organization not found or caller is not a member",
} as const;

export const organizationRestrictedResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description: "The organization has no active subscription, and the caller is not its owner",
} as const;

export const organizationLeadNotFoundResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description: "Lead or organization not found, or caller is not a member",
} as const;

export const organizationUnpaidResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description: "The organization has no active subscription",
} as const;

export const organizationLeadLockedResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description: "The organization has no active subscription, and the lead is not in its preview",
} as const;

export const organizationAdminOnlyResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description: "Caller is not an organization owner or admin",
} as const;

export const organizationOwnerOnlyResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description: "Caller is not the organization owner",
} as const;

export const organizationProductMissingResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description: "Organization not found, caller is not a member, or the organization has no product",
} as const;

export const organizationProductBuildingResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description: "Profile being built (`PRODUCT_BUILDING`)",
} as const;

export function withLoggedRefusal<T extends { reason?: string; status: string }>(outcome: T): T {
  if (outcome.reason !== undefined) {
    addRequestLineFields({ refusal: outcome.reason });
  }

  return outcome;
}

export function toViewerProductDto(product: Product, isSetupDelayed = false): ProductDto {
  const status = isSetupDelayed ? product.status : shownStatus(product);
  return toProductDto({ ...product, status }, isSetupDelayed);
}

export function toProductAnalysisDto(outcome: AnalysisOutcome): ProductAnalysisDto {
  withLoggedRefusal(outcome);

  return outcome.status === "started"
    ? { status: outcome.status, product: toViewerProductDto(outcome.product) }
    : outcome;
}

export function resolveOnboardingRequired(
  organization: OrganizationWithViewerAccess,
  viewerRole: OrganizationRole,
): boolean {
  return viewerRole === "owner" && organizationNeedsOnboarding(organization);
}

export function organizationLogoUrl({ logoKey }: Pick<Organization, "logoKey">): string | null {
  return logoKey === null ? null : publicImageUrl(logoKey);
}

export function toViewerOrganizationDto(
  organization: OrganizationWithViewerAccess,
): OrganizationDto {
  const viewerRole = resolveViewerRole(organization);

  return toOrganizationDto(
    organization,
    viewerRole,
    organizationPlanService.resolveAccessState(organization),
    resolveOnboardingRequired(organization, viewerRole),
    organizationLogoUrl(organization),
  );
}

import type { OrganizationAccessProjection } from "@huglead/db";
import { errors, httpStatus } from "@huglead/shared/constants";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import {
  leadPreviewService,
  organizationPlanService,
  organizationService,
} from "../services/index.js";
import type { DecidableLead } from "../services/lead.service.js";
import { mayDo, type OrganizationAction } from "../services/organization-actions.js";
import {
  isOrganizationAdmin,
  isOrganizationOwner,
  type OrganizationWithMembership,
} from "../services/organization.service.js";

export interface OrganizationMembershipWithAccess extends OrganizationWithMembership {
  access: OrganizationAccessProjection | null;
}

type OrganizationLead = Pick<DecidableLead, "leadId" | "organizationId">;

async function resolveOrganizationMembership(
  organizationId: string,
  userId: string,
): Promise<OrganizationMembershipWithAccess> {
  const resolved = await organizationService.getMembershipAccess(organizationId, userId);
  const viewerRole = resolved?.organization.members[0]?.role;

  if (!resolved || viewerRole === undefined) {
    throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
  }

  return { organization: resolved.organization, viewerRole, access: resolved.access };
}

export async function requireOrganizationMembershipForShellOf(
  organizationId: string,
  userId: string,
): Promise<OrganizationWithMembership> {
  const { organization, viewerRole } = await resolveOrganizationMembership(organizationId, userId);
  return { organization, viewerRole };
}

export async function requireOrganizationMembershipForShell(
  c: Context<AppEnv>,
  organizationId: string,
): Promise<OrganizationWithMembership> {
  const user = requireUser(c);
  return requireOrganizationMembershipForShellOf(organizationId, user.id);
}

export async function requireOrganizationMembershipOf(
  organizationId: string,
  userId: string,
): Promise<OrganizationMembershipWithAccess> {
  const resolved = await resolveOrganizationMembership(organizationId, userId);

  if (!isOrganizationOwner(resolved.viewerRole)) {
    organizationPlanService.assertAccessible(resolved.access);
  }

  return resolved;
}

export async function requireOrganizationActionOf(
  action: OrganizationAction,
  organizationId: string,
  userId: string,
): Promise<OrganizationMembershipWithAccess> {
  const resolved = await requireOrganizationMembershipOf(organizationId, userId);

  if (!mayDo(action, resolved.viewerRole)) {
    throw new HTTPException(httpStatus.FORBIDDEN, { message: errors.FORBIDDEN });
  }

  return resolved;
}

export async function requirePaidOrganizationActionOf(
  action: OrganizationAction,
  organizationId: string,
  userId: string,
): Promise<OrganizationMembershipWithAccess> {
  const resolved = await requireOrganizationActionOf(action, organizationId, userId);
  organizationPlanService.assertAccessible(resolved.access);

  return resolved;
}

export async function requireDecidableLeadOf(
  { leadId, organizationId }: OrganizationLead,
  userId: string,
): Promise<DecidableLead> {
  const { access, viewerRole } = await requireOrganizationActionOf(
    "decideLeads",
    organizationId,
    userId,
  );
  const isPreview = isOrganizationOwner(viewerRole) && access?.subscription === null;

  if (isPreview) {
    await leadPreviewService.assertInPreview(organizationId, leadId);
  } else {
    organizationPlanService.assertAccessible(access);
  }

  return { isPreview, leadId, organizationId };
}

export async function requirePreviewOwner(
  c: Context<AppEnv>,
  organizationId: string,
): Promise<void> {
  const { access } = await requireOrganizationOwnerOf(organizationId, requireUser(c).id);

  if (access?.subscription !== null) {
    organizationPlanService.assertAccessible(access);
  }
}

export async function requireOrganizationMembership(
  c: Context<AppEnv>,
  organizationId: string,
): Promise<OrganizationMembershipWithAccess> {
  return requireOrganizationMembershipOf(organizationId, requireUser(c).id);
}

export async function requireOrganizationAdminOf(
  organizationId: string,
  userId: string,
): Promise<OrganizationMembershipWithAccess> {
  const resolved = await requireOrganizationMembershipOf(organizationId, userId);

  if (!isOrganizationAdmin(resolved.viewerRole)) {
    throw new HTTPException(httpStatus.FORBIDDEN, { message: errors.FORBIDDEN });
  }

  return resolved;
}

export async function requireOrganizationAdmin(
  c: Context<AppEnv>,
  organizationId: string,
): Promise<OrganizationMembershipWithAccess> {
  return requireOrganizationAdminOf(organizationId, requireUser(c).id);
}

export async function requireOrganizationOwnerOf(
  organizationId: string,
  userId: string,
): Promise<OrganizationMembershipWithAccess> {
  const resolved = await requireOrganizationMembershipOf(organizationId, userId);

  if (!isOrganizationOwner(resolved.viewerRole)) {
    throw new HTTPException(httpStatus.FORBIDDEN, { message: errors.FORBIDDEN });
  }

  return resolved;
}

export async function requireOrganizationOwner(
  c: Context<AppEnv>,
  organizationId: string,
): Promise<OrganizationWithMembership> {
  return requireOrganizationOwnerOf(organizationId, requireUser(c).id);
}

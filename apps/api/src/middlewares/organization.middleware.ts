import type { OrganizationAccessProjection } from "@huglead/db";
import { errors, httpStatus } from "@huglead/shared/constants";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { organizationPlanService, organizationService } from "../services/index.js";
import {
  isOrganizationAdmin,
  isOrganizationOwner,
  type OrganizationWithMembership,
} from "../services/organization.service.js";

export interface OrganizationMembershipWithAccess extends OrganizationWithMembership {
  access: OrganizationAccessProjection | null;
}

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

export async function requirePaidOrganizationMembershipOf(
  organizationId: string,
  userId: string,
): Promise<OrganizationMembershipWithAccess> {
  const resolved = await requireOrganizationMembershipOf(organizationId, userId);
  organizationPlanService.assertAccessible(resolved.access);

  return resolved;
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
): Promise<OrganizationWithMembership> {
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

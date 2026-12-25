import type {
  OrganizationInvitePreview,
  OrganizationInviteWithInviter,
  OrganizationMemberWithUser,
} from "@huglead/db";
import * as z from "zod";
import { time } from "../constants/time.constant.js";
import {
  AssignableOrganizationRoleSchema,
  OrganizationRoleSchema,
  type AssignableOrganizationRole,
} from "./organization.dto.js";

export const INVITE_RESEND_THROTTLE_MS = time.ONE_MINUTE;

export const OrganizationInviteSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  role: AssignableOrganizationRoleSchema,
  invitedBy: z.object({ id: z.string(), name: z.string() }),
  since: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  expired: z.boolean(),
  canResend: z.boolean(),
  resendableAt: z.iso.datetime(),
});

export type OrganizationInviteDto = z.infer<typeof OrganizationInviteSchema>;

export const OrganizationInviteResponseSchema = z.object({
  success: z.literal(true),
  data: OrganizationInviteSchema,
});

export type OrganizationInviteResponse = z.infer<typeof OrganizationInviteResponseSchema>;

const OrganizationRosterActiveSchema = z.object({
  status: z.literal("active"),
  id: z.string().min(1),
  userId: z.string(),
  name: z.string(),
  email: z.email(),
  image: z.string().nullable(),
  role: OrganizationRoleSchema,
  since: z.iso.datetime(),
});

export type OrganizationRosterActiveDto = z.infer<typeof OrganizationRosterActiveSchema>;

const OrganizationRosterInvitedSchema = OrganizationInviteSchema.extend({
  status: z.literal("invited"),
});

export type OrganizationRosterInvitedDto = z.infer<typeof OrganizationRosterInvitedSchema>;

export const OrganizationRosterResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    members: z.array(OrganizationRosterActiveSchema),
    invites: z.array(OrganizationRosterInvitedSchema),
  }),
});

export type OrganizationRosterResponse = z.infer<typeof OrganizationRosterResponseSchema>;

export const OrganizationInvitePreviewSchema = z.object({
  organizationName: z.string(),
  inviterName: z.string(),
  role: AssignableOrganizationRoleSchema,
  email: z.email(),
  expired: z.boolean(),
  alreadyAccepted: z.boolean(),
});

export type OrganizationInvitePreviewDto = z.infer<typeof OrganizationInvitePreviewSchema>;

export const OrganizationInvitePreviewResponseSchema = z.object({
  success: z.literal(true),
  data: OrganizationInvitePreviewSchema,
});

export type OrganizationInvitePreviewResponse = z.infer<
  typeof OrganizationInvitePreviewResponseSchema
>;

export const AcceptInviteResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({ organizationId: z.uuid(), organizationSlug: z.string() }),
});

export type AcceptInviteResponse = z.infer<typeof AcceptInviteResponseSchema>;

export const InviteTokenResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({ token: z.string() }),
});

export type InviteTokenResponse = z.infer<typeof InviteTokenResponseSchema>;

export function isInviteExpired(expiresAt: Date, now: Date): boolean {
  return expiresAt.getTime() <= now.getTime();
}

function resendableAtOf(lastSentAt: Date): Date {
  return new Date(lastSentAt.getTime() + INVITE_RESEND_THROTTLE_MS);
}

function assignableRole(role: OrganizationInviteWithInviter["role"]): AssignableOrganizationRole {
  return AssignableOrganizationRoleSchema.parse(role);
}

export function toOrganizationInviteDto(
  invite: OrganizationInviteWithInviter,
  now: Date = new Date(),
): OrganizationInviteDto {
  const resendableAt = resendableAtOf(invite.lastSentAt);

  return {
    id: invite.id,
    email: invite.email,
    role: assignableRole(invite.role),
    invitedBy: { id: invite.invitedBy.id, name: invite.invitedBy.name },
    since: invite.createdAt.toISOString(),
    expiresAt: invite.expiresAt.toISOString(),
    expired: isInviteExpired(invite.expiresAt, now),
    canResend: now.getTime() >= resendableAt.getTime(),
    resendableAt: resendableAt.toISOString(),
  };
}

export function toOrganizationRosterActiveDto(
  member: OrganizationMemberWithUser,
): OrganizationRosterActiveDto {
  return {
    status: "active",
    id: member.id,
    userId: member.user.id,
    name: member.user.name,
    email: member.user.email,
    image: member.user.image,
    role: OrganizationRoleSchema.parse(member.role),
    since: member.createdAt.toISOString(),
  };
}

export function toOrganizationRosterInvitedDto(
  invite: OrganizationInviteWithInviter,
  now: Date = new Date(),
): OrganizationRosterInvitedDto {
  return { status: "invited", ...toOrganizationInviteDto(invite, now) };
}

export function toOrganizationInvitePreviewDto(
  invite: OrganizationInvitePreview,
  now: Date = new Date(),
): OrganizationInvitePreviewDto {
  return {
    organizationName: invite.organization.name,
    inviterName: invite.invitedBy.name,
    role: assignableRole(invite.role),
    email: invite.email,
    expired: isInviteExpired(invite.expiresAt, now),
    alreadyAccepted: invite.acceptedAt !== null,
  };
}

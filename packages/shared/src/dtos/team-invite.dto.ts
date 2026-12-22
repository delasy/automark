import type { TeamInvitePreview, TeamInviteWithInviter, TeamMemberWithUser } from "@automark/db";
import * as z from "zod";
import { time } from "../constants/time.constant.js";
import { AssignableTeamRoleSchema, TeamRoleSchema, type AssignableTeamRole } from "./team.dto.js";

export const INVITE_RESEND_THROTTLE_MS = time.ONE_MINUTE;

export const TeamInviteSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  role: AssignableTeamRoleSchema,
  invitedBy: z.object({ id: z.string(), name: z.string() }),
  since: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  expired: z.boolean(),
  canResend: z.boolean(),
  resendableAt: z.iso.datetime(),
});

export type TeamInviteDto = z.infer<typeof TeamInviteSchema>;

export const TeamInviteResponseSchema = z.object({
  success: z.literal(true),
  data: TeamInviteSchema,
});

export type TeamInviteResponse = z.infer<typeof TeamInviteResponseSchema>;

const TeamRosterActiveSchema = z.object({
  status: z.literal("active"),
  id: z.string().min(1),
  userId: z.string(),
  name: z.string(),
  email: z.email(),
  image: z.string().nullable(),
  role: TeamRoleSchema,
  since: z.iso.datetime(),
});

export type TeamRosterActiveDto = z.infer<typeof TeamRosterActiveSchema>;

const TeamRosterInvitedSchema = TeamInviteSchema.extend({
  status: z.literal("invited"),
});

export type TeamRosterInvitedDto = z.infer<typeof TeamRosterInvitedSchema>;

export const TeamRosterResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    members: z.array(TeamRosterActiveSchema),
    invites: z.array(TeamRosterInvitedSchema),
  }),
});

export type TeamRosterResponse = z.infer<typeof TeamRosterResponseSchema>;

export const TeamInvitePreviewSchema = z.object({
  teamName: z.string(),
  inviterName: z.string(),
  role: AssignableTeamRoleSchema,
  email: z.email(),
  expired: z.boolean(),
  alreadyAccepted: z.boolean(),
});

export type TeamInvitePreviewDto = z.infer<typeof TeamInvitePreviewSchema>;

export const TeamInvitePreviewResponseSchema = z.object({
  success: z.literal(true),
  data: TeamInvitePreviewSchema,
});

export type TeamInvitePreviewResponse = z.infer<typeof TeamInvitePreviewResponseSchema>;

export const AcceptInviteResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({ teamId: z.uuid(), teamSlug: z.string() }),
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

function assignableRole(role: TeamInviteWithInviter["role"]): AssignableTeamRole {
  return AssignableTeamRoleSchema.parse(role);
}

export function toTeamInviteDto(
  invite: TeamInviteWithInviter,
  now: Date = new Date(),
): TeamInviteDto {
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

export function toTeamRosterActiveDto(member: TeamMemberWithUser): TeamRosterActiveDto {
  return {
    status: "active",
    id: member.id,
    userId: member.user.id,
    name: member.user.name,
    email: member.user.email,
    image: member.user.image,
    role: TeamRoleSchema.parse(member.role),
    since: member.createdAt.toISOString(),
  };
}

export function toTeamRosterInvitedDto(
  invite: TeamInviteWithInviter,
  now: Date = new Date(),
): TeamRosterInvitedDto {
  return { status: "invited", ...toTeamInviteDto(invite, now) };
}

export function toTeamInvitePreviewDto(
  invite: TeamInvitePreview,
  now: Date = new Date(),
): TeamInvitePreviewDto {
  return {
    teamName: invite.team.name,
    inviterName: invite.invitedBy.name,
    role: assignableRole(invite.role),
    email: invite.email,
    expired: isInviteExpired(invite.expiresAt, now),
    alreadyAccepted: invite.acceptedAt !== null,
  };
}

import type {
  Prisma,
  TeamInvite,
  TeamInvitePreview,
  TeamInviteSendFields,
  TeamInviteWithInviter,
  TeamMember,
} from "@automark/db";
import { repositories, runNonAtomicSequence, TeamRole as TeamRoleEnum } from "@automark/db";
import { errors, httpStatus, isPlanLimitReached, time } from "@automark/shared/constants";
import type { AssignableTeamRole } from "@automark/shared/dtos";
import { INVITE_RESEND_THROTTLE_MS, isInviteExpired } from "@automark/shared/dtos";
import { HTTPException } from "hono/http-exception";
import { randomBytes, randomUUID } from "node:crypto";
import { reportError } from "../lib/error-reporting.js";
import { PlanLimitReachedError, resolveHeldCap, teamPlanService } from "./team-plan.service.js";

const INVITE_TTL_MS = time.ONE_WEEK;
const INVITE_TOKEN_BYTES = 32;

export interface TeamRoster {
  members: Awaited<ReturnType<typeof repositories.teamMember.listForTeam>>;
  invites: TeamInviteWithInviter[];
}

export interface SendInviteEmailParams {
  toEmail: string;
  token: string;
  teamName: string;
  inviterName: string;
  role: AssignableTeamRole;
}

export interface TeamRosterServiceDeps {
  sendInviteEmail: (params: SendInviteEmailParams) => Promise<void>;
}

interface AcceptedInvite {
  teamId: string;
  teamSlug: string;
}

interface ExpiryWindow {
  now: Date;
  expiresAt: Date;
}

interface InviteSend {
  inviteId: string;
  sentAt: Date;
  overwritten: TeamInviteSendFields | null;
}

function generateToken(): string {
  return randomBytes(INVITE_TOKEN_BYTES).toString("base64url");
}

function expiryWindow(): ExpiryWindow {
  const now = new Date();
  return { now, expiresAt: new Date(now.getTime() + INVITE_TTL_MS) };
}

export class TeamRosterService {
  public constructor(private readonly deps: TeamRosterServiceDeps) {}

  public async getRoster(teamId: string): Promise<TeamRoster> {
    const [members, invites] = await Promise.all([
      repositories.teamMember.listForTeam(teamId),
      repositories.teamInvite.listPendingForTeam(teamId),
    ]);

    return { members, invites };
  }

  public async invite(
    teamId: string,
    inviterId: string,
    email: string,
    role: AssignableTeamRole,
  ): Promise<TeamInviteWithInviter> {
    const { now, expiresAt } = expiryWindow();

    const send = await runNonAtomicSequence(async (tx): Promise<InviteSend> => {
      const existingUser = await repositories.user.findByEmail(email, tx);

      if (existingUser) {
        const membership = await repositories.teamMember.findByTeamAndUser(
          teamId,
          existingUser.id,
          tx,
        );

        if (membership) {
          throw new HTTPException(httpStatus.CONFLICT, { message: errors.MEMBER_ALREADY_EXISTS });
        }
      }

      await this.assertInviteWithinCap(teamId, email, tx);

      const existingInvite = await repositories.teamInvite.findPendingByTeamAndEmail(
        teamId,
        email,
        tx,
      );

      if (existingInvite) {
        const refreshed = await repositories.teamInvite.update(
          existingInvite.id,
          { role, expiresAt, lastSentAt: now },
          tx,
        );

        return {
          inviteId: refreshed.id,
          sentAt: now,
          overwritten: {
            role: existingInvite.role,
            expiresAt: existingInvite.expiresAt,
            lastSentAt: existingInvite.lastSentAt,
          },
        };
      }

      const created = await repositories.teamInvite.create(
        {
          teamId,
          email,
          role,
          token: generateToken(),
          invitedById: inviterId,
          lastSentAt: now,
          expiresAt,
        },
        tx,
      );

      return { inviteId: created.id, sentAt: now, overwritten: null };
    });

    return this.sendAndReturn(send);
  }

  public async resend(teamId: string, inviteId: string): Promise<TeamInviteWithInviter> {
    const { now, expiresAt } = expiryWindow();

    const pending = await runNonAtomicSequence(async (tx) => {
      const invite = await this.loadPendingInvite(inviteId, teamId, tx);
      const claimed = await repositories.teamInvite.claimResend(
        inviteId,
        teamId,
        new Date(now.getTime() - INVITE_RESEND_THROTTLE_MS),
        { expiresAt, lastSentAt: now },
        tx,
      );

      if (!claimed) {
        throw new HTTPException(httpStatus.TOO_MANY_REQUESTS, {
          message: errors.TOO_MANY_REQUESTS,
        });
      }

      return invite;
    });

    return this.sendAndReturn({
      inviteId,
      sentAt: now,
      overwritten: { expiresAt: pending.expiresAt, lastSentAt: pending.lastSentAt },
    });
  }

  public async revoke(teamId: string, inviteId: string): Promise<void> {
    await runNonAtomicSequence(async (tx) => {
      await this.loadPendingInvite(inviteId, teamId, tx);
      await repositories.teamInvite.deleteById(inviteId, tx);
    });
  }

  public async preview(token: string): Promise<TeamInvitePreview> {
    const invite = await repositories.teamInvite.findByToken(token);

    if (!invite) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    return invite;
  }

  public async accept(token: string, userId: string, userEmail: string): Promise<AcceptedInvite> {
    return runNonAtomicSequence(async (tx) => {
      const invite = await repositories.teamInvite.findByToken(token, tx);

      if (!invite) {
        throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
      }

      if (invite.email.toLowerCase() !== userEmail.toLowerCase()) {
        throw new HTTPException(httpStatus.FORBIDDEN, { message: errors.INVITE_EMAIL_MISMATCH });
      }

      const team = await repositories.team.findById(invite.teamId, tx);

      if (!team) {
        throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
      }

      const existingMembership = await repositories.teamMember.findByTeamAndUser(
        invite.teamId,
        userId,
        tx,
      );

      if (existingMembership) {
        if (invite.acceptedAt === null) {
          await repositories.teamInvite.update(invite.id, { acceptedAt: new Date() }, tx);
        }

        await repositories.user.updateLastTeam(userId, invite.teamId, tx);

        return { teamId: team.id, teamSlug: team.slug };
      }

      if (invite.acceptedAt !== null) {
        throw new HTTPException(httpStatus.CONFLICT, { message: errors.INVITE_ALREADY_ACCEPTED });
      }

      if (isInviteExpired(invite.expiresAt, new Date())) {
        throw new HTTPException(httpStatus.GONE, { message: errors.INVITE_EXPIRED });
      }

      const role = invite.role === TeamRoleEnum.admin ? TeamRoleEnum.admin : TeamRoleEnum.member;
      const capPlan = await teamPlanService.getCapPlan(invite.teamId, tx);

      const membership = await repositories.teamMember.createWithinLimit(
        { id: randomUUID(), teamId: invite.teamId, userId, role },
        resolveHeldCap(capPlan, "members").cap,
        tx,
      );

      if (membership === null) {
        throw new HTTPException(httpStatus.CONFLICT, { message: errors.NO_FREE_SEAT });
      }

      await repositories.teamInvite.update(invite.id, { acceptedAt: new Date() }, tx);
      await repositories.user.updateLastTeam(userId, invite.teamId, tx);

      return { teamId: team.id, teamSlug: team.slug };
    });
  }

  public async changeMemberRole(
    teamId: string,
    targetUserId: string,
    role: AssignableTeamRole,
  ): Promise<void> {
    await runNonAtomicSequence(async (tx) => {
      await this.loadMutableMember(teamId, targetUserId, tx);
      await repositories.teamMember.updateRole(teamId, targetUserId, role, tx);
    });
  }

  public async removeMember(
    teamId: string,
    targetUserId: string,
    callerUserId: string,
  ): Promise<void> {
    if (targetUserId === callerUserId) {
      throw new HTTPException(httpStatus.FORBIDDEN, { message: errors.SELF_REMOVAL_FORBIDDEN });
    }

    await runNonAtomicSequence((tx) => this.removeMembershipAndRepoint(teamId, targetUserId, tx));
  }

  public async leave(teamId: string, userId: string): Promise<void> {
    await runNonAtomicSequence((tx) => this.removeMembershipAndRepoint(teamId, userId, tx));
  }

  private async assertInviteWithinCap(
    teamId: string,
    email: string,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    const [capPlan, memberCount, inviteCount] = await Promise.all([
      teamPlanService.getCapPlan(teamId, tx),
      repositories.teamMember.countForTeam(teamId, tx),
      repositories.teamInvite.countOtherUnexpiredPendingForTeam(teamId, email, tx),
    ]);

    const held = resolveHeldCap(capPlan, "members");

    if (isPlanLimitReached(memberCount + inviteCount, held.cap)) {
      throw new PlanLimitReachedError(capPlan.plan, held.heldBy);
    }
  }

  private async loadPendingInvite(
    inviteId: string,
    teamId: string,
    tx: Prisma.TransactionClient,
  ): Promise<TeamInvite> {
    const invite = await repositories.teamInvite.findById(inviteId, tx);

    if (!invite || invite.teamId !== teamId || invite.acceptedAt !== null) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    return invite;
  }

  private async removeMembershipAndRepoint(
    teamId: string,
    userId: string,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    await this.loadMutableMember(teamId, userId, tx);
    await this.repointLastTeam(userId, teamId, tx);
    await repositories.teamMember.deleteByTeamAndUser(teamId, userId, tx);
  }

  private async loadMutableMember(
    teamId: string,
    userId: string,
    tx: Prisma.TransactionClient,
  ): Promise<TeamMember> {
    const membership = await repositories.teamMember.findByTeamAndUser(teamId, userId, tx);

    if (!membership) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    if (membership.role === TeamRoleEnum.owner) {
      throw new HTTPException(httpStatus.FORBIDDEN, { message: errors.OWNER_IMMUTABLE });
    }

    return membership;
  }

  private async repointLastTeam(
    userId: string,
    leftTeamId: string,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    const user = await repositories.user.findById(userId, tx);

    if (user?.lastTeamId !== leftTeamId) {
      return;
    }

    const [fallback] = (await repositories.team.listForUser(userId, tx)).filter(
      (team) => team.id !== leftTeamId,
    );

    await repositories.user.updateLastTeam(userId, fallback?.id ?? null, tx);
  }

  private async sendAndReturn(send: InviteSend): Promise<TeamInviteWithInviter> {
    const invite = await repositories.teamInvite.findByIdWithInviterAndTeam(send.inviteId);

    if (!invite) {
      throw new HTTPException(httpStatus.INTERNAL_SERVER_ERROR, {
        message: errors.INTERNAL_SERVER_ERROR,
      });
    }

    const role = invite.role === TeamRoleEnum.admin ? TeamRoleEnum.admin : TeamRoleEnum.member;

    try {
      await this.deps.sendInviteEmail({
        toEmail: invite.email,
        token: invite.token,
        teamName: invite.team.name,
        inviterName: invite.invitedBy.name,
        role,
      });
    } catch (cause) {
      reportError(cause, {
        extra: { phase: "send_team_invite", teamId: invite.teamId, inviteId: invite.id },
      });
      await this.undoUnsentInvite(send);
      throw new HTTPException(httpStatus.BAD_GATEWAY, { message: errors.INVITE_EMAIL_FAILED });
    }

    return invite;
  }

  private async undoUnsentInvite({ inviteId, sentAt, overwritten }: InviteSend): Promise<void> {
    if (overwritten === null) {
      await repositories.teamInvite.deleteUnsent(inviteId, sentAt);
    } else {
      await repositories.teamInvite.restoreUnsent(inviteId, sentAt, overwritten);
    }
  }
}

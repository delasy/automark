import type {
  OrganizationInvite,
  OrganizationInvitePreview,
  OrganizationInviteSendFields,
  OrganizationInviteWithInviter,
  OrganizationMember,
  Prisma,
} from "@huglead/db";
import {
  OrganizationRole as OrganizationRoleEnum,
  repositories,
  runNonAtomicSequence,
} from "@huglead/db";
import { errors, httpStatus, time } from "@huglead/shared/constants";
import type { AssignableOrganizationRole } from "@huglead/shared/dtos";
import { INVITE_RESEND_THROTTLE_MS, isInviteExpired } from "@huglead/shared/dtos";
import { HTTPException } from "hono/http-exception";
import { randomBytes, randomUUID } from "node:crypto";
import { reportError } from "../lib/error-reporting.js";
import { organizationPlanService } from "./organization-plan.service.js";

const INVITE_TTL_MS = time.ONE_WEEK;
const INVITE_TOKEN_BYTES = 32;

export interface OrganizationRoster {
  members: Awaited<ReturnType<typeof repositories.organizationMember.listForOrganization>>;
  invites: OrganizationInviteWithInviter[];
}

export interface SendInviteEmailParams {
  toEmail: string;
  token: string;
  organizationName: string;
  inviterName: string;
  role: AssignableOrganizationRole;
}

export interface OrganizationRosterServiceDeps {
  sendInviteEmail: (params: SendInviteEmailParams) => Promise<void>;
}

interface AcceptedInvite {
  organizationId: string;
  organizationSlug: string;
}

interface ExpiryWindow {
  now: Date;
  expiresAt: Date;
}

interface InviteSend {
  inviteId: string;
  sentAt: Date;
  overwritten: OrganizationInviteSendFields | null;
}

function generateToken(): string {
  return randomBytes(INVITE_TOKEN_BYTES).toString("base64url");
}

function expiryWindow(): ExpiryWindow {
  const now = new Date();
  return { now, expiresAt: new Date(now.getTime() + INVITE_TTL_MS) };
}

export class OrganizationRosterService {
  public constructor(private readonly deps: OrganizationRosterServiceDeps) {}

  public async getRoster(organizationId: string): Promise<OrganizationRoster> {
    const [members, invites] = await Promise.all([
      repositories.organizationMember.listForOrganization(organizationId),
      repositories.organizationInvite.listPendingForOrganization(organizationId),
    ]);

    return { members, invites };
  }

  public async invite(
    organizationId: string,
    inviterId: string,
    email: string,
    role: AssignableOrganizationRole,
  ): Promise<OrganizationInviteWithInviter> {
    const { now, expiresAt } = expiryWindow();

    const send = await runNonAtomicSequence(async (tx): Promise<InviteSend> => {
      const existingUser = await repositories.user.findByEmail(email, tx);

      if (existingUser) {
        const membership = await repositories.organizationMember.findByOrganizationAndUser(
          organizationId,
          existingUser.id,
          tx,
        );

        if (membership) {
          throw new HTTPException(httpStatus.CONFLICT, { message: errors.MEMBER_ALREADY_EXISTS });
        }
      }

      await organizationPlanService.assertOrganizationAccessible(organizationId, tx);

      const existingInvite =
        await repositories.organizationInvite.findPendingByOrganizationAndEmail(
          organizationId,
          email,
          tx,
        );

      if (existingInvite) {
        const refreshed = await repositories.organizationInvite.update(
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

      const created = await repositories.organizationInvite.create(
        {
          organizationId,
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

  public async resend(
    organizationId: string,
    inviteId: string,
  ): Promise<OrganizationInviteWithInviter> {
    const { now, expiresAt } = expiryWindow();

    const pending = await runNonAtomicSequence(async (tx) => {
      const invite = await this.loadPendingInvite(inviteId, organizationId, tx);
      const claimed = await repositories.organizationInvite.claimResend(
        inviteId,
        organizationId,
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

  public async revoke(organizationId: string, inviteId: string): Promise<void> {
    await runNonAtomicSequence(async (tx) => {
      await this.loadPendingInvite(inviteId, organizationId, tx);
      await repositories.organizationInvite.deleteById(inviteId, tx);
    });
  }

  public async preview(token: string): Promise<OrganizationInvitePreview> {
    const invite = await repositories.organizationInvite.findByToken(token);

    if (!invite) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    return invite;
  }

  public async accept(token: string, userId: string, userEmail: string): Promise<AcceptedInvite> {
    return runNonAtomicSequence(async (tx) => {
      const invite = await repositories.organizationInvite.findByToken(token, tx);

      if (!invite) {
        throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
      }

      if (invite.email.toLowerCase() !== userEmail.toLowerCase()) {
        throw new HTTPException(httpStatus.FORBIDDEN, { message: errors.INVITE_EMAIL_MISMATCH });
      }

      const organization = await repositories.organization.findById(invite.organizationId, tx);

      if (!organization) {
        throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
      }

      const existingMembership = await repositories.organizationMember.findByOrganizationAndUser(
        invite.organizationId,
        userId,
        tx,
      );

      if (existingMembership) {
        if (invite.acceptedAt === null) {
          await repositories.organizationInvite.update(invite.id, { acceptedAt: new Date() }, tx);
        }

        await repositories.user.updateLastOrganization(userId, invite.organizationId, tx);

        return { organizationId: organization.id, organizationSlug: organization.slug };
      }

      if (invite.acceptedAt !== null) {
        throw new HTTPException(httpStatus.CONFLICT, { message: errors.INVITE_ALREADY_ACCEPTED });
      }

      if (isInviteExpired(invite.expiresAt, new Date())) {
        throw new HTTPException(httpStatus.GONE, { message: errors.INVITE_EXPIRED });
      }

      const role =
        invite.role === OrganizationRoleEnum.admin
          ? OrganizationRoleEnum.admin
          : OrganizationRoleEnum.member;

      await organizationPlanService.assertOrganizationAccessible(invite.organizationId, tx);
      await repositories.organizationMember.createWithinLimit(
        { id: randomUUID(), organizationId: invite.organizationId, userId, role },
        null,
        tx,
      );
      await repositories.organizationInvite.update(invite.id, { acceptedAt: new Date() }, tx);
      await repositories.user.updateLastOrganization(userId, invite.organizationId, tx);

      return { organizationId: organization.id, organizationSlug: organization.slug };
    });
  }

  public async changeMemberRole(
    organizationId: string,
    targetUserId: string,
    role: AssignableOrganizationRole,
  ): Promise<void> {
    await runNonAtomicSequence(async (tx) => {
      await this.loadMutableMember(organizationId, targetUserId, tx);
      await repositories.organizationMember.updateRole(organizationId, targetUserId, role, tx);
    });
  }

  public async removeMember(
    organizationId: string,
    targetUserId: string,
    callerUserId: string,
  ): Promise<void> {
    if (targetUserId === callerUserId) {
      throw new HTTPException(httpStatus.FORBIDDEN, { message: errors.SELF_REMOVAL_FORBIDDEN });
    }

    await runNonAtomicSequence((tx) =>
      this.removeMembershipAndRepoint(organizationId, targetUserId, tx),
    );
  }

  public async leave(organizationId: string, userId: string): Promise<void> {
    await runNonAtomicSequence((tx) => this.removeMembershipAndRepoint(organizationId, userId, tx));
  }

  private async loadPendingInvite(
    inviteId: string,
    organizationId: string,
    tx: Prisma.TransactionClient,
  ): Promise<OrganizationInvite> {
    const invite = await repositories.organizationInvite.findById(inviteId, tx);

    if (!invite || invite.organizationId !== organizationId || invite.acceptedAt !== null) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    return invite;
  }

  private async removeMembershipAndRepoint(
    organizationId: string,
    userId: string,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    await this.loadMutableMember(organizationId, userId, tx);
    await this.repointLastOrganization(userId, organizationId, tx);
    await repositories.organizationMember.deleteByOrganizationAndUser(organizationId, userId, tx);
  }

  private async loadMutableMember(
    organizationId: string,
    userId: string,
    tx: Prisma.TransactionClient,
  ): Promise<OrganizationMember> {
    const membership = await repositories.organizationMember.findByOrganizationAndUser(
      organizationId,
      userId,
      tx,
    );

    if (!membership) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    if (membership.role === OrganizationRoleEnum.owner) {
      throw new HTTPException(httpStatus.FORBIDDEN, { message: errors.OWNER_IMMUTABLE });
    }

    return membership;
  }

  private async repointLastOrganization(
    userId: string,
    leftOrganizationId: string,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    const user = await repositories.user.findById(userId, tx);

    if (user?.lastOrganizationId !== leftOrganizationId) {
      return;
    }

    const [fallback] = (await repositories.organization.listForUser(userId, tx)).filter(
      (organization) => organization.id !== leftOrganizationId,
    );

    await repositories.user.updateLastOrganization(userId, fallback?.id ?? null, tx);
  }

  private async sendAndReturn(send: InviteSend): Promise<OrganizationInviteWithInviter> {
    const invite = await repositories.organizationInvite.findByIdWithInviterAndOrganization(
      send.inviteId,
    );

    if (!invite) {
      throw new HTTPException(httpStatus.INTERNAL_SERVER_ERROR, {
        message: errors.INTERNAL_SERVER_ERROR,
      });
    }

    const role =
      invite.role === OrganizationRoleEnum.admin
        ? OrganizationRoleEnum.admin
        : OrganizationRoleEnum.member;

    try {
      await this.deps.sendInviteEmail({
        toEmail: invite.email,
        token: invite.token,
        organizationName: invite.organization.name,
        inviterName: invite.invitedBy.name,
        role,
      });
    } catch (cause) {
      reportError(cause, {
        extra: {
          phase: "send_organization_invite",
          organizationId: invite.organizationId,
          inviteId: invite.id,
        },
      });
      await this.undoUnsentInvite(send);
      throw new HTTPException(httpStatus.BAD_GATEWAY, { message: errors.INVITE_EMAIL_FAILED });
    }

    return invite;
  }

  private async undoUnsentInvite({ inviteId, sentAt, overwritten }: InviteSend): Promise<void> {
    if (overwritten === null) {
      await repositories.organizationInvite.deleteUnsent(inviteId, sentAt);
    } else {
      await repositories.organizationInvite.restoreUnsent(inviteId, sentAt, overwritten);
    }
  }
}

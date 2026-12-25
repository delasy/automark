import type {
  Prisma,
  Team,
  TeamMembershipAccess,
  TeamPlan,
  TeamRole,
  TeamSubscription,
  TeamWithViewerAccess,
  TeamWithViewerRole,
} from "@huglead/db";
import { repositories, runNonAtomicSequence, TeamRole as TeamRoleEnum } from "@huglead/db";
import { errors, httpStatus, isReservedTeamSlug, limits } from "@huglead/shared/constants";
import type { SlugUnavailableReason } from "@huglead/shared/dtos";
import { teamSlugSchema } from "@huglead/shared/validators";
import { HTTPException } from "hono/http-exception";
import { randomUUID } from "node:crypto";
import { teamPlan as teamPlanConstants } from "../constants/team-plan.constant.js";
import { defaultTeamName } from "../lib/default-team-name.js";
import { reportError } from "../lib/error-reporting.js";
import type { PaddleProvider } from "../lib/payments/paddle-provider.js";
import { timeStage } from "../lib/request-timing.js";
import type { TeamLogoService } from "./team-logo.service.js";

export interface TeamWithMembership {
  team: TeamWithViewerRole;
  viewerRole: TeamRole;
}

export interface TeamsWithLastTeam {
  lastTeam: TeamWithViewerAccess | null;
  teams: TeamWithViewerAccess[];
}

export interface SlugAvailability {
  available: boolean;
  reason?: SlugUnavailableReason;
}

export interface TeamServiceDeps {
  paddle: Pick<PaddleProvider, "cancelSubscriptionImmediately">;
  teamLogo: Pick<TeamLogoService, "remove">;
}

export interface CreateTeamOptions {
  fixtureSubscription?: boolean;
}

type TeamCleanupStep = () => Promise<unknown>;

async function runTeamCleanupStep(
  op: string,
  teamId: string,
  step: TeamCleanupStep,
): Promise<void> {
  try {
    await step();
  } catch (err) {
    reportError(err, { extra: { op, teamId } });
  }
}

const ENSURE_TEAM_ATTEMPTS = 5;

const FIXTURE_SUBSCRIPTION_PLAN: TeamPlan = "team";

function fixtureSubscriptionOf(teamId: string) {
  const currentPeriodStart = new Date();
  const currentPeriodEnd = new Date(currentPeriodStart);
  currentPeriodEnd.setUTCMonth(currentPeriodEnd.getUTCMonth() + 1);

  return {
    teamId,
    plan: FIXTURE_SUBSCRIPTION_PLAN,
    paddleSubscriptionId: `sub_e2e_${teamId}`,
    status: "active",
    billingInterval: "month",
    currentPeriodStart,
    currentPeriodEnd,
  } as const;
}

export class TeamService {
  public constructor(private readonly deps: TeamServiceDeps) {}

  public async getMembershipAccess(
    teamId: string,
    userId: string,
  ): Promise<TeamMembershipAccess | null> {
    return timeStage("membership", () => repositories.team.findMembershipAccess(teamId, userId));
  }

  public async isMemberBySlug(slug: string, userId: string): Promise<boolean> {
    return repositories.team.isMemberBySlug(slug, userId);
  }

  public async listWithAccessAndLastTeamForUser(userId: string): Promise<TeamsWithLastTeam> {
    const { lastTeamId, teams } = await repositories.team.listWithAccessAndLastTeamForUser(userId);
    const lastTeam = lastTeamId === null ? undefined : teams.find((team) => team.id === lastTeamId);

    return { lastTeam: lastTeam ?? null, teams };
  }

  public async resolveLandingTeamWithAccess(userId: string): Promise<TeamWithViewerAccess | null> {
    const { lastTeam, teams } = await this.listWithAccessAndLastTeamForUser(userId);

    return lastTeam ?? teams[0] ?? null;
  }

  public async recordLastSeen(userId: string, teamId: string): Promise<void> {
    await repositories.user.updateLastTeam(userId, teamId);
  }

  public async checkSlugAvailability(
    slug: string,
    excludeTeamId: string | undefined,
  ): Promise<SlugAvailability> {
    const parsed = teamSlugSchema.safeParse(slug);

    if (!parsed.success) {
      return { available: false, reason: "invalid" };
    }

    if (isReservedTeamSlug(parsed.data)) {
      return { available: false, reason: "reserved" };
    }

    const count = await repositories.team.countActiveBySlug(parsed.data, excludeTeamId);

    if (count > 0) {
      return { available: false, reason: "taken" };
    }

    return { available: true };
  }

  public async create(
    userId: string,
    name: string,
    slug: string,
    options: CreateTeamOptions = {},
  ): Promise<Team> {
    const normalizedSlug = this.requireWritableSlug(slug);
    const teamId = randomUUID();

    return runNonAtomicSequence(async (client) => {
      await this.assertSlugFree(normalizedSlug, undefined, client);
      const team = await repositories.team.createForOwnerWithinLimit(
        { id: teamId, name, slug: normalizedSlug },
        userId,
        limits.MAX_TEAMS_PER_USER,
        client,
      );

      if (team === null) {
        throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
      }

      if (options.fixtureSubscription === true) {
        await repositories.teamSubscription.create(fixtureSubscriptionOf(team.id), client);
      }

      await repositories.user.updateLastTeam(userId, team.id, client);
      return team;
    });
  }

  public async ensureForUser(userId: string, accountName: string): Promise<TeamWithViewerAccess> {
    const existing = await this.resolveLandingTeamWithAccess(userId);

    if (existing !== null) {
      return existing;
    }

    const name = defaultTeamName(accountName);

    for (let attempt = 0; attempt < ENSURE_TEAM_ATTEMPTS; attempt += 1) {
      const created = await repositories.team.createForOwnerWithinLimit(
        { id: randomUUID(), name, slug: `team-${randomUUID().slice(0, 8)}` },
        userId,
        1,
      );

      if (created !== null) {
        await repositories.user.updateLastTeam(userId, created.id);
      }

      const team = await this.resolveLandingTeamWithAccess(userId);

      if (team !== null) {
        return team;
      }
    }

    throw new Error("No free slug found for the user's first team");
  }

  public async update(teamId: string, update: { name?: string; slug?: string }): Promise<Team> {
    const normalizedSlug =
      update.slug === undefined ? undefined : this.requireWritableSlug(update.slug);

    return runNonAtomicSequence(async (tx) => {
      const existing = await repositories.team.findById(teamId, tx);

      if (!existing) {
        throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
      }

      if (normalizedSlug !== undefined && normalizedSlug !== existing.slug) {
        await this.assertSlugFree(normalizedSlug, teamId, tx);
      }

      return repositories.team.update(
        teamId,
        {
          ...(update.name === undefined ? {} : { name: update.name }),
          ...(normalizedSlug === undefined ? {} : { slug: normalizedSlug }),
        },
        tx,
      );
    });
  }

  public async softDelete(teamId: string, userId: string): Promise<void> {
    const { subscription, team } = await runNonAtomicSequence(async (tx) => {
      const team = await repositories.team.findById(teamId, tx);

      if (!team) {
        throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
      }

      const [fallbackTeam] = (await repositories.team.listForUser(userId, tx)).filter(
        (t) => t.id !== teamId,
      );

      if (!fallbackTeam) {
        throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
      }

      const subscription = await repositories.teamSubscription.findByTeamId(teamId, tx);

      const user = await repositories.user.findById(userId, tx);

      if (user?.lastTeamId === teamId) {
        await repositories.user.updateLastTeam(userId, fallbackTeam.id, tx);
      }

      await repositories.team.softDelete(teamId, tx);

      await runTeamCleanupStep("team-membership-delete", teamId, () =>
        repositories.teamMember.deleteByTeam(teamId, tx),
      );

      return { subscription, team };
    });

    await this.cancelSubscriptionNow(subscription);
    await runTeamCleanupStep("team-logo-remove", teamId, () => this.deps.teamLogo.remove(team));
  }

  private async cancelSubscriptionNow(subscription: TeamSubscription | null): Promise<void> {
    if (subscription === null || subscription.status === "canceled") {
      return;
    }

    try {
      await this.deps.paddle.cancelSubscriptionImmediately(subscription.paddleSubscriptionId);

      await repositories.teamSubscription.update(subscription.id, {
        status: "canceled",
        ...teamPlanConstants.CLEARED_PENDING,
      });
    } catch (err) {
      reportError(err, {
        extra: {
          phase: "team_delete_subscription_cancel",
          teamId: subscription.teamId,
          paddleSubscriptionId: subscription.paddleSubscriptionId,
        },
      });
    }
  }

  private requireWritableSlug(slug: string): string {
    const parsed = teamSlugSchema.safeParse(slug);

    if (!parsed.success) {
      throw new HTTPException(httpStatus.BAD_REQUEST, { message: errors.INVALID_DATA });
    }

    if (isReservedTeamSlug(parsed.data)) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
    }

    return parsed.data;
  }

  private async assertSlugFree(
    slug: string,
    excludeTeamId: string | undefined,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    const count = await repositories.team.countActiveBySlug(slug, excludeTeamId, tx);

    if (count > 0) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
    }
  }
}

export const isTeamOwner = (role: TeamRole): boolean => role === TeamRoleEnum.owner;

export const isTeamAdmin = (role: TeamRole): boolean =>
  role === TeamRoleEnum.owner || role === TeamRoleEnum.admin;

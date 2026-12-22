import type { Prisma, TeamInvite as TeamInviteRow } from "@prisma/client";

export type TeamInvite = TeamInviteRow;

type TeamInviteWithInviterRow = Prisma.TeamInviteGetPayload<{
  include: { invitedBy: { select: { id: true; name: true } } };
}>;
export type TeamInviteWithInviter = TeamInviteWithInviterRow;

type TeamInviteWithInviterAndTeamRow = Prisma.TeamInviteGetPayload<{
  include: {
    invitedBy: { select: { id: true; name: true } };
    team: { select: { name: true } };
  };
}>;
export type TeamInviteWithInviterAndTeam = TeamInviteWithInviterAndTeamRow;

type TeamInvitePreviewRow = Prisma.TeamInviteGetPayload<{
  include: {
    invitedBy: { select: { name: true } };
    team: { select: { name: true } };
  };
}>;
export type TeamInvitePreview = TeamInvitePreviewRow;

export type TeamInviteSendFields = Pick<
  Prisma.TeamInviteUncheckedUpdateManyInput,
  "role" | "expiresAt" | "lastSentAt"
>;

export interface TeamInviteDelegate {
  count(args: { where: Prisma.TeamInviteWhereInput }): Promise<number>;
  create(args: {
    data: Prisma.TeamInviteCreateInput | Prisma.TeamInviteUncheckedCreateInput;
  }): Promise<TeamInviteRow>;
  delete(args: { where: { id: string } }): Promise<TeamInviteRow>;
  deleteMany(args: { where: Prisma.TeamInviteWhereInput }): Promise<{ count: number }>;
  findFirst<T extends Prisma.TeamInviteFindFirstArgs>(
    args: Prisma.SelectSubset<T, Prisma.TeamInviteFindFirstArgs>,
  ): Promise<Prisma.TeamInviteGetPayload<T> | null>;
  findMany<T extends Prisma.TeamInviteFindManyArgs>(
    args?: Prisma.SelectSubset<T, Prisma.TeamInviteFindManyArgs>,
  ): Promise<Array<Prisma.TeamInviteGetPayload<T>>>;
  update(args: {
    where: { id: string };
    data: Prisma.TeamInviteUpdateInput | Prisma.TeamInviteUncheckedUpdateInput;
  }): Promise<TeamInviteRow>;
  updateMany(args: {
    where: Prisma.TeamInviteWhereInput;
    data: Prisma.TeamInviteUncheckedUpdateManyInput;
  }): Promise<{ count: number }>;
}

export interface TeamInviteRepositoryParams {
  teamInvite: TeamInviteDelegate;
}

export class TeamInviteRepository {
  public constructor(private readonly prisma: TeamInviteRepositoryParams) {}

  public async create(
    data: Prisma.TeamInviteUncheckedCreateInput,
    tx: TeamInviteRepositoryParams = this.prisma,
  ): Promise<TeamInvite> {
    return tx.teamInvite.create({ data });
  }

  public async findById(
    id: string,
    tx: TeamInviteRepositoryParams = this.prisma,
  ): Promise<TeamInvite | null> {
    const row = await tx.teamInvite.findFirst({ where: { id } });
    return row;
  }

  public async findByIdWithInviterAndTeam(
    id: string,
    tx: TeamInviteRepositoryParams = this.prisma,
  ): Promise<TeamInviteWithInviterAndTeam | null> {
    const row = await tx.teamInvite.findFirst({
      where: { id },
      include: {
        invitedBy: { select: { id: true, name: true } },
        team: { select: { name: true } },
      },
    });

    return row;
  }

  public async findPendingByTeamAndEmail(
    teamId: string,
    email: string,
    tx: TeamInviteRepositoryParams = this.prisma,
  ): Promise<TeamInvite | null> {
    const row = await tx.teamInvite.findFirst({ where: { teamId, email, acceptedAt: null } });
    return row;
  }

  public async countUnexpiredPendingForTeam(
    teamId: string,
    tx: TeamInviteRepositoryParams = this.prisma,
  ): Promise<number> {
    return tx.teamInvite.count({
      where: { teamId, acceptedAt: null, expiresAt: { gt: new Date() } },
    });
  }

  public async countOtherUnexpiredPendingForTeam(
    teamId: string,
    exceptEmail: string,
    tx: TeamInviteRepositoryParams = this.prisma,
  ): Promise<number> {
    return tx.teamInvite.count({
      where: {
        teamId,
        email: { not: exceptEmail },
        acceptedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
  }

  public async hasUnexpiredPendingForEmail(
    email: string,
    tx: TeamInviteRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const row = await tx.teamInvite.findFirst({
      where: { email, acceptedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true },
    });

    return row !== null;
  }

  public async findByToken(
    token: string,
    tx: TeamInviteRepositoryParams = this.prisma,
  ): Promise<TeamInvitePreview | null> {
    const row = await tx.teamInvite.findFirst({
      where: { token },
      include: {
        invitedBy: { select: { name: true } },
        team: { select: { name: true } },
      },
    });

    return row;
  }

  public async listPendingForTeam(
    teamId: string,
    tx: TeamInviteRepositoryParams = this.prisma,
  ): Promise<TeamInviteWithInviter[]> {
    const rows = await tx.teamInvite.findMany({
      where: { teamId, acceptedAt: null },
      orderBy: { createdAt: "desc" },
      include: { invitedBy: { select: { id: true, name: true } } },
    });

    return rows;
  }

  public async update(
    id: string,
    data: Prisma.TeamInviteUncheckedUpdateInput,
    tx: TeamInviteRepositoryParams = this.prisma,
  ): Promise<TeamInvite> {
    return tx.teamInvite.update({ where: { id }, data });
  }

  public async claimResend(
    id: string,
    teamId: string,
    cutoff: Date,
    data: Prisma.TeamInviteUncheckedUpdateManyInput,
    tx: TeamInviteRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const { count } = await tx.teamInvite.updateMany({
      where: { id, teamId, acceptedAt: null, lastSentAt: { lte: cutoff } },
      data,
    });

    return count === 1;
  }

  public async deleteById(id: string, tx: TeamInviteRepositoryParams = this.prisma): Promise<void> {
    await tx.teamInvite.delete({ where: { id } });
  }

  public async deleteUnsent(
    id: string,
    sentAt: Date,
    tx: TeamInviteRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.teamInvite.deleteMany({ where: { id, acceptedAt: null, lastSentAt: sentAt } });
  }

  public async restoreUnsent(
    id: string,
    sentAt: Date,
    overwritten: TeamInviteSendFields,
    tx: TeamInviteRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.teamInvite.updateMany({
      where: { id, acceptedAt: null, lastSentAt: sentAt },
      data: overwritten,
    });
  }
}

import type { Prisma, TeamSubscription as TeamSubscriptionRow } from "@prisma/client";

export type TeamSubscription = TeamSubscriptionRow;

export type TeamSubscriptionCreate = Prisma.TeamSubscriptionUncheckedCreateInput;

export type TeamSubscriptionUpdate = Prisma.TeamSubscriptionUncheckedUpdateInput;

export interface TeamSubscriptionDelegate {
  findFirst<T extends Prisma.TeamSubscriptionFindFirstArgs>(
    args: Prisma.SelectSubset<T, Prisma.TeamSubscriptionFindFirstArgs>,
  ): Promise<Prisma.TeamSubscriptionGetPayload<T> | null>;
  findMany<T extends Prisma.TeamSubscriptionFindManyArgs>(
    args?: Prisma.SelectSubset<T, Prisma.TeamSubscriptionFindManyArgs>,
  ): Promise<Array<Prisma.TeamSubscriptionGetPayload<T>>>;
  update(args: {
    where: { id: string };
    data: Prisma.TeamSubscriptionUncheckedUpdateInput;
  }): Promise<TeamSubscriptionRow>;
  updateMany(args: {
    where: Prisma.TeamSubscriptionWhereInput;
    data: Prisma.TeamSubscriptionUncheckedUpdateInput;
  }): Promise<{ count: number }>;
  create(args: { data: Prisma.TeamSubscriptionUncheckedCreateInput }): Promise<TeamSubscriptionRow>;
  deleteMany(args: { where: { teamId: string } }): Promise<{ count: number }>;
}

export interface TeamSubscriptionRepositoryParams {
  teamSubscription: TeamSubscriptionDelegate;
}

export class TeamSubscriptionRepository {
  public constructor(private readonly prisma: TeamSubscriptionRepositoryParams) {}

  public async findByTeamId(
    teamId: string,
    tx: TeamSubscriptionRepositoryParams = this.prisma,
  ): Promise<TeamSubscription | null> {
    const row = await tx.teamSubscription.findFirst({ where: { teamId } });
    return row;
  }

  public async findByPaddleSubscriptionId(
    paddleSubscriptionId: string,
    tx: TeamSubscriptionRepositoryParams = this.prisma,
  ): Promise<TeamSubscription | null> {
    const row = await tx.teamSubscription.findFirst({ where: { paddleSubscriptionId } });
    return row;
  }

  public async create(
    data: TeamSubscriptionCreate,
    tx: TeamSubscriptionRepositoryParams = this.prisma,
  ): Promise<TeamSubscription> {
    return tx.teamSubscription.create({ data });
  }

  public async deleteByTeamId(
    teamId: string,
    tx: TeamSubscriptionRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.teamSubscription.deleteMany({ where: { teamId } });
  }

  public async update(
    id: string,
    data: TeamSubscriptionUpdate,
    tx: TeamSubscriptionRepositoryParams = this.prisma,
  ): Promise<TeamSubscription> {
    return tx.teamSubscription.update({ where: { id }, data });
  }

  public async updateWhilePendingFilled(
    id: string,
    data: TeamSubscriptionUpdate,
    tx: TeamSubscriptionRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const { count } = await tx.teamSubscription.updateMany({
      where: { id, pendingEffectiveAt: { not: null } },
      data,
    });

    return count > 0;
  }

  public async updateWhilePendingEmpty(
    id: string,
    data: TeamSubscriptionUpdate,
    tx: TeamSubscriptionRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const { count } = await tx.teamSubscription.updateMany({
      where: { id, pendingEffectiveAt: null },
      data,
    });

    return count === 1;
  }

  public async updateIfStatusAndEventNewer(
    id: string,
    fromStatus: TeamSubscription["status"],
    occurredAt: Date,
    data: TeamSubscriptionUpdate,
    tx: TeamSubscriptionRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const { count } = await tx.teamSubscription.updateMany({
      where: {
        id,
        status: fromStatus,
        OR: [{ lastPaddleEventAt: null }, { lastPaddleEventAt: { lt: occurredAt } }],
      },
      data,
    });

    return count > 0;
  }

  public async updateIfNoNewerEvent(
    id: string,
    occurredAt: Date,
    data: TeamSubscriptionUpdate,
    tx: TeamSubscriptionRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const { count } = await tx.teamSubscription.updateMany({
      where: {
        id,
        OR: [{ lastPaddleEventAt: null }, { lastPaddleEventAt: { lte: occurredAt } }],
      },
      data,
    });

    return count > 0;
  }

  public async updateIfUnchanged(
    id: string,
    updatedAt: Date,
    data: TeamSubscriptionUpdate,
    tx: TeamSubscriptionRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const { count } = await tx.teamSubscription.updateMany({
      where: { id, updatedAt },
      data: { ...data, updatedAt: new Date() },
    });

    return count > 0;
  }

  public async listDuePendingChanges(
    dueBefore: Date,
    tx: TeamSubscriptionRepositoryParams = this.prisma,
  ): Promise<TeamSubscription[]> {
    const rows = await tx.teamSubscription.findMany({
      where: { pendingEffectiveAt: { lte: dueBefore } },
      orderBy: { pendingEffectiveAt: "asc" },
    });

    return rows;
  }
}

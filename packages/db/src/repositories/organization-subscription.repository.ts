import type {
  OrganizationSubscription as OrganizationSubscriptionRow,
  Prisma,
} from "@prisma/client";

export type OrganizationSubscription = OrganizationSubscriptionRow;

export type OrganizationSubscriptionCreate = Prisma.OrganizationSubscriptionUncheckedCreateInput;

export type OrganizationSubscriptionUpdate = Prisma.OrganizationSubscriptionUncheckedUpdateInput;

export interface OrganizationSubscriptionDelegate {
  findFirst<T extends Prisma.OrganizationSubscriptionFindFirstArgs>(
    args: Prisma.SelectSubset<T, Prisma.OrganizationSubscriptionFindFirstArgs>,
  ): Promise<Prisma.OrganizationSubscriptionGetPayload<T> | null>;
  findMany<T extends Prisma.OrganizationSubscriptionFindManyArgs>(
    args?: Prisma.SelectSubset<T, Prisma.OrganizationSubscriptionFindManyArgs>,
  ): Promise<Array<Prisma.OrganizationSubscriptionGetPayload<T>>>;
  update(args: {
    where: { id: string };
    data: Prisma.OrganizationSubscriptionUncheckedUpdateInput;
  }): Promise<OrganizationSubscriptionRow>;
  updateMany(args: {
    where: Prisma.OrganizationSubscriptionWhereInput;
    data: Prisma.OrganizationSubscriptionUncheckedUpdateInput;
  }): Promise<{ count: number }>;
  create(args: {
    data: Prisma.OrganizationSubscriptionUncheckedCreateInput;
  }): Promise<OrganizationSubscriptionRow>;
  deleteMany(args: { where: { organizationId: string } }): Promise<{ count: number }>;
}

export interface OrganizationSubscriptionRepositoryParams {
  organizationSubscription: OrganizationSubscriptionDelegate;
}

export class OrganizationSubscriptionRepository {
  public constructor(private readonly prisma: OrganizationSubscriptionRepositoryParams) {}

  public async findByOrganizationId(
    organizationId: string,
    tx: OrganizationSubscriptionRepositoryParams = this.prisma,
  ): Promise<OrganizationSubscription | null> {
    const row = await tx.organizationSubscription.findFirst({ where: { organizationId } });
    return row;
  }

  public async findByPaddleSubscriptionId(
    paddleSubscriptionId: string,
    tx: OrganizationSubscriptionRepositoryParams = this.prisma,
  ): Promise<OrganizationSubscription | null> {
    const row = await tx.organizationSubscription.findFirst({ where: { paddleSubscriptionId } });
    return row;
  }

  public async create(
    data: OrganizationSubscriptionCreate,
    tx: OrganizationSubscriptionRepositoryParams = this.prisma,
  ): Promise<OrganizationSubscription> {
    return tx.organizationSubscription.create({ data });
  }

  public async deleteByOrganizationId(
    organizationId: string,
    tx: OrganizationSubscriptionRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.organizationSubscription.deleteMany({ where: { organizationId } });
  }

  public async update(
    id: string,
    data: OrganizationSubscriptionUpdate,
    tx: OrganizationSubscriptionRepositoryParams = this.prisma,
  ): Promise<OrganizationSubscription> {
    return tx.organizationSubscription.update({ where: { id }, data });
  }

  public async updateWhilePendingFilled(
    id: string,
    data: OrganizationSubscriptionUpdate,
    tx: OrganizationSubscriptionRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const { count } = await tx.organizationSubscription.updateMany({
      where: { id, pendingEffectiveAt: { not: null } },
      data,
    });

    return count > 0;
  }

  public async updateWhilePendingEmpty(
    id: string,
    data: OrganizationSubscriptionUpdate,
    tx: OrganizationSubscriptionRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const { count } = await tx.organizationSubscription.updateMany({
      where: { id, pendingEffectiveAt: null },
      data,
    });

    return count === 1;
  }

  public async updateIfStatusAndEventNewer(
    id: string,
    fromStatus: OrganizationSubscription["status"],
    occurredAt: Date,
    data: OrganizationSubscriptionUpdate,
    tx: OrganizationSubscriptionRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const { count } = await tx.organizationSubscription.updateMany({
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
    data: OrganizationSubscriptionUpdate,
    tx: OrganizationSubscriptionRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const { count } = await tx.organizationSubscription.updateMany({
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
    data: OrganizationSubscriptionUpdate,
    tx: OrganizationSubscriptionRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const { count } = await tx.organizationSubscription.updateMany({
      where: { id, updatedAt },
      data: { ...data, updatedAt: new Date() },
    });

    return count > 0;
  }

  public async listDuePendingChanges(
    dueBefore: Date,
    tx: OrganizationSubscriptionRepositoryParams = this.prisma,
  ): Promise<OrganizationSubscription[]> {
    const rows = await tx.organizationSubscription.findMany({
      where: { pendingEffectiveAt: { lte: dueBefore } },
      orderBy: { pendingEffectiveAt: "asc" },
    });

    return rows;
  }
}

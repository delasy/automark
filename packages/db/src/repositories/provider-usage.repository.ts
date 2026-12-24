import type { Prisma, ProviderUsage } from "@prisma/client";

export interface ProviderUsageDelegate {
  aggregate(args: {
    where: Prisma.ProviderUsageWhereInput;
    _sum: { costMicros: true };
  }): Promise<{ _sum: { costMicros: number | null } }>;
  create(args: { data: Prisma.ProviderUsageUncheckedCreateInput }): Promise<ProviderUsage>;
}

export interface ProviderUsageRepositoryParams {
  providerUsage: ProviderUsageDelegate;
}

export class ProviderUsageRepository {
  public constructor(private readonly prisma: ProviderUsageRepositoryParams) {}

  public async create(
    data: Prisma.ProviderUsageUncheckedCreateInput,
    tx: ProviderUsageRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.providerUsage.create({ data });
  }

  public async costMicrosSince(
    since: Date,
    tx: ProviderUsageRepositoryParams = this.prisma,
  ): Promise<number> {
    const { _sum: sum } = await tx.providerUsage.aggregate({
      where: { createdAt: { gte: since } },
      _sum: { costMicros: true },
    });

    return sum.costMicros ?? 0;
  }
}

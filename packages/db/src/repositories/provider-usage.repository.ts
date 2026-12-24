import type { Prisma, ProviderUsage } from "@prisma/client";

export interface ProviderUsageDelegate {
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
}

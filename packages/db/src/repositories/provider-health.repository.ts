import type { UsageProvider } from "@huglead/storage-values";
import type { ProviderHealth } from "@prisma/client";
import { Prisma } from "@prisma/client";

interface SuspendInput {
  now: Date;
  provider: UsageProvider;
  until: Date;
}

export interface ProviderHealthDelegate {
  findUnique(args: { where: { provider: UsageProvider } }): Promise<ProviderHealth | null>;
  upsert(args: {
    where: { provider: UsageProvider };
    create: Prisma.ProviderHealthUncheckedCreateInput;
    update: Prisma.ProviderHealthUncheckedUpdateInput;
  }): Promise<ProviderHealth>;
}

export interface ProviderHealthRepositoryParams {
  providerHealth: ProviderHealthDelegate;
  $executeRaw(query: Prisma.Sql): Promise<number>;
}

export class ProviderHealthRepository {
  public constructor(private readonly prisma: ProviderHealthRepositoryParams) {}

  public async find(
    provider: UsageProvider,
    tx: ProviderHealthRepositoryParams = this.prisma,
  ): Promise<ProviderHealth | null> {
    return tx.providerHealth.findUnique({ where: { provider } });
  }

  public async recordFailure(
    provider: UsageProvider,
    tx: ProviderHealthRepositoryParams = this.prisma,
  ): Promise<number> {
    const { failureCount } = await tx.providerHealth.upsert({
      where: { provider },
      create: { provider, failureCount: 1 },
      update: { failureCount: { increment: 1 } },
    });

    return failureCount;
  }

  public async recordSuccess(
    provider: UsageProvider,
    askedAt: Date = new Date(),
    tx: ProviderHealthRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.$executeRaw(Prisma.sql`
      INSERT INTO "provider_health" ("id", "provider", "updatedAt")
      VALUES (${crypto.randomUUID()}, ${provider}, ${new Date()})
      ON CONFLICT ("provider") DO UPDATE SET
        "failureCount" = 0,
        "suspendedUntil" = NULL,
        "updatedAt" = excluded."updatedAt"
      WHERE "provider_health"."updatedAt" <= ${askedAt}
        AND (
          "provider_health"."failureCount" > 0
          OR "provider_health"."suspendedUntil" IS NOT NULL
        )
    `);
  }

  public async suspend(
    { now, provider, until }: SuspendInput,
    tx: ProviderHealthRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const changed = await tx.$executeRaw(Prisma.sql`
      INSERT INTO "provider_health" ("id", "provider", "suspendedUntil", "updatedAt")
      VALUES (${crypto.randomUUID()}, ${provider}, ${until}, ${now})
      ON CONFLICT ("provider") DO UPDATE SET
        "suspendedUntil" = excluded."suspendedUntil",
        "updatedAt" = excluded."updatedAt"
      WHERE "provider_health"."suspendedUntil" IS NULL
        OR "provider_health"."suspendedUntil" <= ${now}
    `);

    return changed > 0;
  }
}

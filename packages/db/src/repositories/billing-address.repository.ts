import type { BillingAddress, Prisma } from "@prisma/client";

export interface BillingAddressDelegate {
  findFirst(args: { where: { teamId: string } }): Promise<BillingAddress | null>;
  upsert(args: {
    where: { teamId: string };
    create: Prisma.BillingAddressUncheckedCreateInput;
    update: Prisma.BillingAddressUncheckedUpdateInput;
  }): Promise<BillingAddress>;
}

export interface BillingAddressRepositoryParams {
  billingAddress: BillingAddressDelegate;
}

export class BillingAddressRepository {
  public constructor(private readonly prisma: BillingAddressRepositoryParams) {}

  public async findByTeam(
    teamId: string,
    tx: BillingAddressRepositoryParams = this.prisma,
  ): Promise<BillingAddress | null> {
    return tx.billingAddress.findFirst({ where: { teamId } });
  }

  public async upsert(
    teamId: string,
    data: Omit<Prisma.BillingAddressUncheckedCreateInput, "teamId">,
    tx: BillingAddressRepositoryParams = this.prisma,
  ): Promise<BillingAddress> {
    return tx.billingAddress.upsert({
      where: { teamId },
      create: { teamId, ...data },
      update: data,
    });
  }
}

export type { BillingAddress };

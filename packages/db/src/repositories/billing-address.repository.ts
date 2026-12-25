import type { BillingAddress, Prisma } from "@prisma/client";

export interface BillingAddressDelegate {
  findFirst(args: { where: { organizationId: string } }): Promise<BillingAddress | null>;
  upsert(args: {
    where: { organizationId: string };
    create: Prisma.BillingAddressUncheckedCreateInput;
    update: Prisma.BillingAddressUncheckedUpdateInput;
  }): Promise<BillingAddress>;
}

export interface BillingAddressRepositoryParams {
  billingAddress: BillingAddressDelegate;
}

export class BillingAddressRepository {
  public constructor(private readonly prisma: BillingAddressRepositoryParams) {}

  public async findByOrganization(
    organizationId: string,
    tx: BillingAddressRepositoryParams = this.prisma,
  ): Promise<BillingAddress | null> {
    return tx.billingAddress.findFirst({ where: { organizationId } });
  }

  public async upsert(
    organizationId: string,
    data: Omit<Prisma.BillingAddressUncheckedCreateInput, "organizationId">,
    tx: BillingAddressRepositoryParams = this.prisma,
  ): Promise<BillingAddress> {
    return tx.billingAddress.upsert({
      where: { organizationId },
      create: { organizationId, ...data },
      update: data,
    });
  }
}

export type { BillingAddress };

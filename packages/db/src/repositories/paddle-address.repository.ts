import type { PaddleAddress, Prisma } from "@prisma/client";

export interface PaddleAddressDelegate {
  findUnique(args: {
    where: { userId_organizationId: { userId: string; organizationId: string } };
  }): Promise<PaddleAddress | null>;
  upsert(args: {
    where: { userId_organizationId: { userId: string; organizationId: string } };
    create: Prisma.PaddleAddressUncheckedCreateInput;
    update: Prisma.PaddleAddressUncheckedUpdateInput;
  }): Promise<PaddleAddress>;
}

export interface PaddleAddressRepositoryParams {
  paddleAddress: PaddleAddressDelegate;
}

export class PaddleAddressRepository {
  public constructor(private readonly prisma: PaddleAddressRepositoryParams) {}

  public async findByUserAndOrganization(
    userId: string,
    organizationId: string,
    tx: PaddleAddressRepositoryParams = this.prisma,
  ): Promise<PaddleAddress | null> {
    return tx.paddleAddress.findUnique({
      where: { userId_organizationId: { userId, organizationId } },
    });
  }

  public async set(
    userId: string,
    organizationId: string,
    paddleAddressId: string,
    tx: PaddleAddressRepositoryParams = this.prisma,
  ): Promise<PaddleAddress> {
    return tx.paddleAddress.upsert({
      where: { userId_organizationId: { userId, organizationId } },
      create: { userId, organizationId, paddleAddressId },
      update: { paddleAddressId },
    });
  }
}

export type { PaddleAddress };

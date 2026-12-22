import type { PaddleAddress, Prisma } from "@prisma/client";

export interface PaddleAddressDelegate {
  findUnique(args: {
    where: { userId_teamId: { userId: string; teamId: string } };
  }): Promise<PaddleAddress | null>;
  upsert(args: {
    where: { userId_teamId: { userId: string; teamId: string } };
    create: Prisma.PaddleAddressUncheckedCreateInput;
    update: Prisma.PaddleAddressUncheckedUpdateInput;
  }): Promise<PaddleAddress>;
}

export interface PaddleAddressRepositoryParams {
  paddleAddress: PaddleAddressDelegate;
}

export class PaddleAddressRepository {
  public constructor(private readonly prisma: PaddleAddressRepositoryParams) {}

  public async findByUserAndTeam(
    userId: string,
    teamId: string,
    tx: PaddleAddressRepositoryParams = this.prisma,
  ): Promise<PaddleAddress | null> {
    return tx.paddleAddress.findUnique({ where: { userId_teamId: { userId, teamId } } });
  }

  public async set(
    userId: string,
    teamId: string,
    paddleAddressId: string,
    tx: PaddleAddressRepositoryParams = this.prisma,
  ): Promise<PaddleAddress> {
    return tx.paddleAddress.upsert({
      where: { userId_teamId: { userId, teamId } },
      create: { userId, teamId, paddleAddressId },
      update: { paddleAddressId },
    });
  }
}

export type { PaddleAddress };

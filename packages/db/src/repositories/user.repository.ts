import type { Prisma, User } from "@prisma/client";

export interface UserDelegate {
  count(args: { where: Prisma.UserWhereInput }): Promise<number>;
  findFirst(args: { where: { email: string } }): Promise<User | null>;
  findUnique(args: { where: { id: string } }): Promise<User | null>;
  update(args: { where: { id: string }; data: Prisma.UserUpdateInput }): Promise<User>;
  updateMany(args: {
    where: Prisma.UserWhereInput;
    data: Prisma.UserUpdateManyMutationInput | Prisma.UserUncheckedUpdateManyInput;
  }): Promise<{ count: number }>;
}

export interface UserRepositoryParams {
  user: UserDelegate;
}

export class UserRepository {
  public constructor(private readonly prisma: UserRepositoryParams) {}

  public async findById(id: string, tx: UserRepositoryParams = this.prisma) {
    return tx.user.findUnique({ where: { id } });
  }

  public async findByEmail(email: string, tx: UserRepositoryParams = this.prisma) {
    return tx.user.findFirst({ where: { email } });
  }

  public async updateImage(
    id: string,
    image: string | null,
    tx: UserRepositoryParams = this.prisma,
  ): Promise<User> {
    return tx.user.update({ where: { id }, data: { image } });
  }

  public async replaceImage(
    id: string,
    from: string | null,
    to: string | null,
    tx: UserRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const { count } = await tx.user.updateMany({ where: { id, image: from }, data: { image: to } });
    return count === 1;
  }

  public async updateLastOrganization(
    id: string,
    organizationId: string | null,
    tx: UserRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.user.updateMany({ where: { id }, data: { lastOrganizationId: organizationId } });
  }

  public async setEmailVerified(
    id: string,
    emailVerified: boolean,
    tx: UserRepositoryParams = this.prisma,
  ): Promise<User> {
    return tx.user.update({ where: { id }, data: { emailVerified } });
  }

  public async setPaddleCustomerId(
    id: string,
    paddleCustomerId: string,
    tx: UserRepositoryParams = this.prisma,
  ): Promise<User> {
    return tx.user.update({ where: { id }, data: { paddleCustomerId } });
  }

  public async markTrialUsed(
    id: string,
    startedAt: Date,
    tx: UserRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const { count } = await tx.user.updateMany({
      where: { id, OR: [{ trialUsedAt: null }, { trialUsedAt: startedAt }] },
      data: { trialUsedAt: startedAt },
    });

    return count === 1;
  }

  public async usedTrialBefore(
    id: string,
    startedAt: Date,
    tx: UserRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const count = await tx.user.count({ where: { id, trialUsedAt: { lt: startedAt } } });
    return count > 0;
  }
}

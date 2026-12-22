import type { Account, Prisma } from "@prisma/client";

type AccountLink = Pick<
  Prisma.AccountUncheckedCreateInput,
  "id" | "accountId" | "providerId" | "userId"
>;

export interface AccountDelegate {
  upsert(args: {
    where: Prisma.AccountWhereUniqueInput;
    create: Prisma.AccountUncheckedCreateInput;
    update: Prisma.AccountUncheckedUpdateInput;
  }): Promise<Account>;
  deleteMany(args: { where: { userId: string; providerId: string } }): Promise<{ count: number }>;
}

export interface AccountRepositoryParams {
  account: AccountDelegate;
}

const NO_TOKENS = {
  accessToken: null,
  refreshToken: null,
  idToken: null,
  accessTokenExpiresAt: null,
  refreshTokenExpiresAt: null,
} as const satisfies Prisma.AccountUncheckedUpdateInput;

export class AccountRepository {
  public constructor(private readonly prisma: AccountRepositoryParams) {}

  public async linkWithoutTokens(
    link: AccountLink,
    tx: AccountRepositoryParams = this.prisma,
  ): Promise<Account> {
    return tx.account.upsert({
      where: {
        providerId_accountId: { providerId: link.providerId, accountId: link.accountId },
      },
      create: { ...link, ...NO_TOKENS },
      update: { userId: link.userId, ...NO_TOKENS },
    });
  }

  public async deleteForUserByProvider(
    userId: string,
    providerId: string,
    tx: AccountRepositoryParams = this.prisma,
  ): Promise<number> {
    const { count } = await tx.account.deleteMany({ where: { userId, providerId } });
    return count;
  }
}

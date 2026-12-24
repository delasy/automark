import type { Prisma } from "@prisma/client";

export interface OauthConsentDelegate {
  count(args: { where: Prisma.OauthConsentWhereInput }): Promise<number>;
}

export interface OauthConsentRepositoryParams {
  oauthConsent: OauthConsentDelegate;
}

export class OauthConsentRepository {
  public constructor(private readonly prisma: OauthConsentRepositoryParams) {}

  public async existsFromBefore(
    userId: string,
    clientId: string,
    before: Date,
    tx: OauthConsentRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const count = await tx.oauthConsent.count({
      where: { userId, clientId, createdAt: { lt: before } },
    });

    return count > 0;
  }
}

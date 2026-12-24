import { Prisma } from "@prisma/client";
import { IdRowSchema, parseRawRows } from "./row-page.js";

export interface OauthClientRepositoryParams {
  $queryRaw<T = unknown>(query: Prisma.Sql): Promise<T>;
}

export class OauthClientRepository {
  public constructor(private readonly prisma: OauthClientRepositoryParams) {}

  public async deleteUnused(
    untouchedSince: Date,
    limit: number,
    tx: OauthClientRepositoryParams = this.prisma,
  ): Promise<number> {
    const deleted = await tx.$queryRaw(Prisma.sql`
      DELETE FROM "oauth_client" WHERE "id" IN (
        SELECT c."id" FROM "oauth_client" c
        WHERE c."updatedAt" < ${untouchedSince}
          AND NOT EXISTS (SELECT 1 FROM "oauth_consent" a WHERE a."clientId" = c."clientId")
        ORDER BY c."updatedAt" ASC
        LIMIT ${limit}
      )
      RETURNING "id"
    `);

    return parseRawRows("deleteUnused", IdRowSchema, deleted).length;
  }
}

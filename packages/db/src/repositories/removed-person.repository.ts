import { Prisma } from "@prisma/client";
import { collectChunked } from "../d1-columns.js";

export interface RemovedPersonDelegate {
  findMany(args: {
    where: Prisma.RemovedPersonWhereInput;
    select: { profileHash: true };
  }): Promise<{ profileHash: string }[]>;
}

export interface RemovedPersonRepositoryParams {
  removedPerson: RemovedPersonDelegate;
  $executeRaw(query: Prisma.Sql): Promise<number>;
}

export class RemovedPersonRepository {
  public constructor(private readonly prisma: RemovedPersonRepositoryParams) {}

  public async add(
    profileHash: string,
    tx: RemovedPersonRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.$executeRaw(Prisma.sql`
      INSERT INTO "removed_person" ("id", "profileHash", "createdAt")
      VALUES (${crypto.randomUUID()}, ${profileHash}, ${new Date()})
      ON CONFLICT DO NOTHING
    `);
  }

  public async findExisting(
    profileHashes: readonly string[],
    tx: RemovedPersonRepositoryParams = this.prisma,
  ): Promise<Set<string>> {
    const rows = await collectChunked(profileHashes, async (chunk) =>
      tx.removedPerson.findMany({
        where: { profileHash: { in: chunk } },
        select: { profileHash: true },
      }),
    );

    return new Set(rows.map((row) => row.profileHash));
  }

  public async listHashesSince(
    since: Date,
    tx: RemovedPersonRepositoryParams = this.prisma,
  ): Promise<Set<string>> {
    const rows = await tx.removedPerson.findMany({
      where: { createdAt: { gte: since } },
      select: { profileHash: true },
    });

    return new Set(rows.map((row) => row.profileHash));
  }
}

import * as z from "zod";

const DbNowRowsSchema = z.array(z.object({ now: z.number() }));

export interface SystemRepositoryParams {
  $queryRaw<T = unknown>(query: TemplateStringsArray, ...values: unknown[]): Promise<T>;
}

export class SystemRepository {
  public constructor(private readonly prisma: SystemRepositoryParams) {}

  public async now(tx: SystemRepositoryParams = this.prisma): Promise<Date> {
    const rows = await tx.$queryRaw`SELECT CAST(unixepoch('subsec') * 1000 AS INTEGER) AS "now"`;
    const parsed = DbNowRowsSchema.safeParse(rows);
    const first = parsed.success ? parsed.data[0] : undefined;

    if (!first) {
      throw new Error("SystemRepository.now: unexpected clock result shape");
    }

    return new Date(first.now);
  }
}

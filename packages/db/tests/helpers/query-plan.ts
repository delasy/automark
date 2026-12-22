import type { PrismaClient } from "@prisma/client";
import * as z from "zod";

const QueryPlanSchema = z.array(z.object({ detail: z.string() }));

export type PlannedStatement = "DELETE" | "INSERT" | "SELECT" | "UPDATE";

interface RecordedClient {
  readonly client: PrismaClient;
  readonly statements: readonly string[];
  resetStatements(): void;
}

export async function queryPlan(client: PrismaClient, sql: string): Promise<string[]> {
  const params = Array.from(sql.matchAll(/\?/g), () => "x");
  const rows: unknown = await client.$queryRawUnsafe(`EXPLAIN QUERY PLAN ${sql}`, ...params);

  return QueryPlanSchema.parse(rows).map((row) => row.detail);
}

export async function readPlans(
  d1: RecordedClient,
  read: () => Promise<unknown>,
  statementKind: PlannedStatement = "SELECT",
): Promise<string[][]> {
  d1.resetStatements();
  await read();
  const planned = d1.statements.filter((sql) =>
    sql.trimStart().toUpperCase().startsWith(statementKind),
  );

  return Promise.all(planned.map(async (sql) => queryPlan(d1.client, sql)));
}

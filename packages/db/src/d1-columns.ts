import * as z from "zod";

export const D1DateSchema = z.union([z.string(), z.number(), z.date()]).transform((value, ctx) => {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    ctx.addIssue({ code: "custom", message: "Not a timestamp" });
    return z.NEVER;
  }

  return date;
});

export function decodeJsonColumn<T>(column: string, schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);

  if (!parsed.success) {
    throw new Error(`${column} holds an unexpected value: ${parsed.error.message}`);
  }

  return parsed.data;
}

const StringListSchema = z.array(z.string());

export function decodeStringList(column: string, value: unknown): string[] {
  return decodeJsonColumn(column, StringListSchema, value);
}

export const D1_MAX_BOUND_PARAMETERS = 100;
const PARAMETER_BUDGET = 80;

export function chunkBoundParameters<T>(values: readonly T[], parametersPerValue = 1): T[][] {
  if (values.length === 0) {
    return [];
  }

  const size = Math.max(1, Math.floor(PARAMETER_BUDGET / parametersPerValue));
  const chunks: T[][] = [];

  for (let index = 0; index < values.length; index += size) {
    chunks.push(values.slice(index, index + size));
  }

  return chunks;
}

export async function collectChunked<TValue, TRow>(
  values: readonly TValue[],
  run: (chunk: TValue[]) => Promise<TRow[]>,
  parametersPerValue = 1,
): Promise<TRow[]> {
  const chunks = chunkBoundParameters(values, parametersPerValue);
  const pages = await Promise.all(chunks.map((chunk) => run(chunk)));
  return pages.flat();
}

export async function countChunked<T>(
  values: readonly T[],
  run: (chunk: T[]) => Promise<number>,
  parametersPerValue = 1,
): Promise<number> {
  const counts = await Promise.all(
    chunkBoundParameters(values, parametersPerValue).map((chunk) => run(chunk)),
  );

  return counts.reduce((total, count) => total + count, 0);
}

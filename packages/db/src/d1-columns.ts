import * as z from "zod";

export const D1DateSchema = z.union([z.string(), z.number(), z.date()]).transform((value, ctx) => {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    ctx.addIssue({ code: "custom", message: "Not a timestamp" });
    return z.NEVER;
  }

  return date;
});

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
): Promise<TRow[]> {
  const pages = await Promise.all(chunkBoundParameters(values).map((chunk) => run(chunk)));
  return pages.flat();
}

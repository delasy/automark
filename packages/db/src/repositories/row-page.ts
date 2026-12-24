import * as z from "zod";

export const IdRowSchema = z.object({ id: z.string() });

export function parseRawRows<T>(label: string, schema: z.ZodType<T>, result: unknown): T[] {
  const parsed = z.array(schema).safeParse(result);

  if (!parsed.success) {
    throw new Error(`${label} returned unexpected rows: ${parsed.error.message}`);
  }

  return parsed.data;
}

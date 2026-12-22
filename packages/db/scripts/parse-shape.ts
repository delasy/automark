import * as z from "zod";

export function parseShape<Schema extends z.ZodType>(
  schema: Schema,
  value: unknown,
  source: string,
): z.output<Schema> {
  const result = schema.safeParse(value);

  if (!result.success) {
    throw new Error(`${source}: unexpected shape\n${z.prettifyError(result.error)}`);
  }

  return result.data;
}

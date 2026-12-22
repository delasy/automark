import * as z from "zod";

export function parseEnv<S extends z.ZodType>(schema: S, source: unknown): z.infer<S> {
  const parsed = schema.safeParse(source);

  if (!parsed.success) {
    console.error("Invalid environment variables:", z.treeifyError(parsed.error));
    throw new Error("Invalid environment variables");
  }

  return parsed.data;
}

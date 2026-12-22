import * as z from "zod";

interface WholeNumberRange {
  max: number;
  min: number;
}

const PortEnvSchema = z.object({
  WEB_PORT: z.string().optional(),
});

const portEnv = PortEnvSchema.parse(process.env);

export function wholeNumberSchema(range: Readonly<WholeNumberRange>) {
  return z.string().regex(/^\d+$/).transform(Number).pipe(z.int().min(range.min).max(range.max));
}

export function webPortFromEnv(range: Readonly<WholeNumberRange>): number | undefined {
  const value = portEnv.WEB_PORT;

  if (value === undefined || value === "") {
    return undefined;
  }

  const parsed = wholeNumberSchema(range).safeParse(value);

  if (!parsed.success) {
    throw new Error(
      `WEB_PORT must be a whole number from ${range.min} to ${range.max}, as ./dx.sh exports it, ` +
        `got "${value}".`,
    );
  }

  return parsed.data;
}

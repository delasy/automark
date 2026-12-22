import * as z from "zod";

const PoolIdSchema = z.object({ VITEST_POOL_ID: z.coerce.number().int().positive() });

export function vitestPoolId(): number {
  return PoolIdSchema.parse(process.env).VITEST_POOL_ID;
}

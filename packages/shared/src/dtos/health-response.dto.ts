import * as z from "zod";

export const HealthResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    database: z.boolean(),
  }),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export function toHealthResponseDto(input: { database: boolean }): HealthResponse {
  return { success: true, data: { database: input.database } };
}

import * as z from "zod";

export const SuccessResponseSchema = z.object({
  success: z.literal(true).describe("Always true: the call worked."),
  data: z.unknown().optional().describe("Unused: success alone reports the outcome."),
});

export interface SuccessResponse<T = unknown> {
  success: true;
  data?: T;
}

export function toSuccessResponseDto(): { success: true };
export function toSuccessResponseDto<T>(data: T): { success: true; data: T };
export function toSuccessResponseDto<T>(data?: T): SuccessResponse<T> {
  return data === undefined ? { success: true } : { success: true, data };
}

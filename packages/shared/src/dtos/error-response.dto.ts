import * as z from "zod";

export const ErrorResponseSchema = z.object({
  success: z.literal(false),
  message: z.string(),
  details: z
    .array(
      z.object({
        field: z.string(),
        message: z.string(),
      }),
    )
    .optional(),
});

export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;

export function toErrorResponseDto(code: string, error?: z.ZodError): ErrorResponse {
  return {
    success: false,
    message: code,

    ...(error === undefined
      ? {}
      : {
          details: error.issues.map((issue) => ({
            field: issue.path.join("."),
            message: issue.message,
          })),
        }),

    ...(error === undefined || process.env.NODE_ENV !== "production"
      ? {}
      : { tree: z.treeifyError(error) }),
  };
}

import * as z from "zod";

export const AvatarPresignResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    uploadUrl: z.url(),
    publicUrl: z.url(),
  }),
});

export type AvatarPresignResponse = z.infer<typeof AvatarPresignResponseSchema>;

export const AvatarMutationResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    image: z.url().nullable(),
  }),
});

export type AvatarMutationResponse = z.infer<typeof AvatarMutationResponseSchema>;

import * as z from "zod";

export const TeamSuggestionSchema = z.object({
  name: z.string(),
  slug: z.string(),
});

export type TeamSuggestionDto = z.infer<typeof TeamSuggestionSchema>;

export const TeamSuggestionResponseSchema = z.object({
  success: z.literal(true),
  data: TeamSuggestionSchema,
});

export type TeamSuggestionResponse = z.infer<typeof TeamSuggestionResponseSchema>;

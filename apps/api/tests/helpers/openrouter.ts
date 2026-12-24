import * as z from "zod";

export const COMPLETIONS_URL = "https://openrouter.ai/api/v1/chat/completions";

export const CompletionRequestSchema = z.looseObject({
  messages: z.tuple([
    z.object({ role: z.literal("system"), content: z.string() }),
    z.object({ role: z.literal("user"), content: z.string() }),
  ]),
});

interface BilledUsage {
  cost: number;
  total_tokens: number;
}

export function completion(answer: unknown, usage: BilledUsage): Response {
  return Response.json({
    choices: [{ finish_reason: "stop", message: { content: JSON.stringify(answer) } }],
    usage,
  });
}

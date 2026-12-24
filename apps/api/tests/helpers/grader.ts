import * as z from "zod";
import { routeFetch } from "./fetch-routes.js";

export const COMPLETIONS_URL = "https://openrouter.ai/api/v1/chat/completions";

const AskedSignalSchema = z.looseObject({ ref: z.int(), untrusted_text: z.string() });

const CompletionBodySchema = z.looseObject({
  messages: z.tuple([
    z.object({ role: z.literal("system"), content: z.string() }),
    z.object({ role: z.literal("user"), content: z.string() }),
  ]),
});

const UserMessageSchema = z.looseObject({ signals: z.array(AskedSignalSchema) });

type AskedSignal = z.infer<typeof AskedSignalSchema>;

export interface GraderRequest {
  settings: Record<string, unknown>;
  system: string;
  user: z.infer<typeof UserMessageSchema>;
}

export interface AnsweredGrade {
  ref: number;
  intent: number;
  fit: number;
  kind: string;
  whyNow: string;
}

export function gradeFor(
  { ref }: Pick<AskedSignal, "ref">,
  data: Partial<AnsweredGrade> = {},
): AnsweredGrade {
  return { ref, intent: 90, fit: 80, kind: "asking", whyNow: "Asks for a tool today.", ...data };
}

export function answerGrades(
  answer: (signals: AskedSignal[]) => AnsweredGrade[] | Promise<AnsweredGrade[]> = (signals) =>
    signals.map((signal) => gradeFor(signal)),
): GraderRequest[] {
  const requests: GraderRequest[] = [];

  routeFetch(COMPLETIONS_URL, async (request) => {
    const { messages, ...settings } = CompletionBodySchema.parse(await request.json());
    const [system, { content }] = messages;
    const user = UserMessageSchema.parse(JSON.parse(content));
    requests.push({ settings, system: system.content, user });
    const grades = await answer(user.signals);

    return Response.json({
      choices: [
        {
          finish_reason: "stop",
          message: { content: JSON.stringify({ grades }) },
        },
      ],
      usage: { total_tokens: 1200, cost: 0.0015 },
    });
  });

  return requests;
}

export function askedTexts({ user }: GraderRequest): string[] {
  return user.signals.map((signal) => signal.untrusted_text);
}

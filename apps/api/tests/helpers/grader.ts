import * as z from "zod";
import type { PersonVerdict } from "../../src/engine/grading/engagement-fit.js";
import { routeFetch } from "./fetch-routes.js";
import { completion, CompletionRequestSchema, COMPLETIONS_URL } from "./openrouter.js";

const AskedSignalSchema = z.looseObject({ ref: z.int(), untrusted_text: z.string() });

const UserMessageSchema = z.looseObject({ signals: z.array(AskedSignalSchema) });

type AskedSignal = z.infer<typeof AskedSignalSchema>;

export interface GraderRequest {
  settings: Record<string, unknown>;
  system: string;
  user: z.infer<typeof UserMessageSchema>;
}

export interface AnsweredGrade extends PersonVerdict {
  ref: number;
  intent: number;
  fit: number;
  kind: string;
  whyNow: string;
  company: string;
}

export function gradeFor(
  { ref }: Pick<AskedSignal, "ref">,
  data: Partial<AnsweredGrade> = {},
): AnsweredGrade {
  return {
    ref,
    intent: 90,
    fit: 80,
    kind: "asking",
    whyNow: "Asks for a tool today.",
    company: "",
    role: "match",
    seniority: "match",
    companyKind: "unknown",
    companySize: "unknown",
    place: "unknown",
    ruledOut: "no",
    ...data,
  };
}

export function answerGrades(
  answer: (signals: AskedSignal[]) => AnsweredGrade[] | Promise<AnsweredGrade[]> = (signals) =>
    signals.map((signal) => gradeFor(signal)),
): GraderRequest[] {
  const requests: GraderRequest[] = [];

  routeFetch(COMPLETIONS_URL, async (request) => {
    const { messages, ...settings } = CompletionRequestSchema.parse(await request.json());
    const [system, { content }] = messages;
    const user = UserMessageSchema.parse(JSON.parse(content));
    requests.push({ settings, system: system.content, user });
    const grades = await answer(user.signals);

    return completion({ grades }, { total_tokens: 1200, cost: 0.0015 });
  });

  return requests;
}

export function askedTexts({ user }: GraderRequest): string[] {
  return user.signals.map((signal) => signal.untrusted_text);
}

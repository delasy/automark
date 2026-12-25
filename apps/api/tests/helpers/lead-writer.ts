import type { MessageChannel } from "@huglead/db";
import * as z from "zod";
import { routeFetch } from "./fetch-routes.js";
import { completion, CompletionRequestSchema, COMPLETIONS_URL } from "./openrouter.js";

const InputSchema = z.looseObject({
  channels: z.array(z.looseObject({ channel: z.string(), problems: z.array(z.string()) })),
});

export interface WriterCall {
  body: z.infer<typeof CompletionRequestSchema>;
  input: z.infer<typeof InputSchema>;
  system: string;
}

interface WrittenMessage {
  channel: MessageChannel;
  disclosure?: string;
  mentions_product?: boolean;
  subject?: string;
  text: string;
}

interface WriterChoice {
  best_channel?: MessageChannel;
  best_channel_reason?: string;
}

type WriterReply = () => Promise<Response> | Response;

export function writes(
  messages: readonly WrittenMessage[],
  choice: WriterChoice = {},
): WriterReply {
  const answer = {
    messages: messages.map((message) => ({
      disclosure: "",
      mentions_product: false,
      subject: "",
      ...message,
    })),
    best_channel: "reply",
    best_channel_reason: "Asked in public.",
    ...choice,
  };

  return () => completion(answer, { total_tokens: 900, cost: 0.02 });
}

export function fails(status: number, headers: Record<string, string> = {}): WriterReply {
  return () => Response.json({ error: { code: status } }, { status, headers });
}

export function serveWriter(...replies: readonly WriterReply[]): WriterCall[] {
  const calls: WriterCall[] = [];

  routeFetch(COMPLETIONS_URL, async (request) => {
    const body = CompletionRequestSchema.parse(await request.json());
    const [system, user] = body.messages;
    const reply = replies[calls.length];

    calls.push({
      body,
      input: InputSchema.parse(JSON.parse(user.content)),
      system: system.content,
    });

    if (reply === undefined) {
      throw new Error(`The writer was asked ${String(calls.length)} times`);
    }

    return reply();
  });

  return calls;
}

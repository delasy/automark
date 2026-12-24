import type { MessageChannel } from "@huglead/db";
import * as z from "zod";
import { routeFetch } from "./fetch-routes.js";

export const COMPLETIONS_URL = "https://openrouter.ai/api/v1/chat/completions";

const RequestSchema = z.looseObject({
  messages: z.tuple([
    z.object({ role: z.literal("system"), content: z.string() }),
    z.object({ role: z.literal("user"), content: z.string() }),
  ]),
});

const InputSchema = z.looseObject({
  channels: z.array(z.looseObject({ channel: z.string(), problems: z.array(z.string()) })),
});

export interface WriterCall {
  body: z.infer<typeof RequestSchema>;
  input: z.infer<typeof InputSchema>;
  system: string;
}

interface WrittenMessage {
  channel: MessageChannel;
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
  const content = JSON.stringify({
    messages: messages.map((message) => ({ subject: "", ...message })),
    best_channel: "reply",
    best_channel_reason: "Asked in public.",
    ...choice,
  });

  return () =>
    Response.json({
      choices: [{ finish_reason: "stop", message: { content } }],
      usage: { total_tokens: 900, cost: 0.02 },
    });
}

export function fails(status: number, headers: Record<string, string> = {}): WriterReply {
  return () => Response.json({ error: { code: status } }, { status, headers });
}

export function serveWriter(...replies: readonly WriterReply[]): WriterCall[] {
  const calls: WriterCall[] = [];

  routeFetch(COMPLETIONS_URL, async (request) => {
    const body = RequestSchema.parse(await request.json());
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

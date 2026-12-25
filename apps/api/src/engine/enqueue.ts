import type { MessageSendRequest } from "@cloudflare/workers-types";
import { bindings } from "../bindings.js";
import { chunksOf } from "./chunks.js";
import type { EngineMessage } from "./messages.js";

export const MAX_MESSAGES_PER_BATCH = 100;

export async function enqueue(
  message: EngineMessage,
  options?: { delaySeconds?: number },
): Promise<void> {
  await bindings.JOBS.send(message, options);
}

export async function enqueueTogether(
  messages: ReadonlyArray<MessageSendRequest<EngineMessage>>,
): Promise<void> {
  if (messages.length > 0) {
    await bindings.JOBS.sendBatch(messages);
  }
}

export async function enqueueAll(messages: readonly EngineMessage[]): Promise<void> {
  for (const batch of chunksOf(messages, MAX_MESSAGES_PER_BATCH)) {
    await enqueueTogether(batch.map((body) => ({ body })));
  }
}

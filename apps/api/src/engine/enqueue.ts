import { bindings } from "../bindings.js";
import type { EngineMessage } from "./messages.js";

const MAX_MESSAGES_PER_BATCH = 100;

export async function enqueue(
  message: EngineMessage,
  options?: { delaySeconds?: number },
): Promise<void> {
  await bindings.JOBS.send(message, options);
}

export async function enqueueAll(messages: readonly EngineMessage[]): Promise<void> {
  for (let start = 0; start < messages.length; start += MAX_MESSAGES_PER_BATCH) {
    const batch = messages.slice(start, start + MAX_MESSAGES_PER_BATCH);

    await bindings.JOBS.sendBatch(batch.map((body) => ({ body })));
  }
}

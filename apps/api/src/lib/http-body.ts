export interface DiscardableBody {
  body: ReadableStream<Uint8Array> | null;
}

export async function discardBody(response: DiscardableBody): Promise<void> {
  const { body } = response;

  if (body === null) {
    return;
  }

  if (body.locked) {
    throw new Error("a locked body can't be discarded");
  }

  try {
    await body.cancel();
  } catch {
    // Only an errored stream rejects an unlocked body's cancel(), and the status already spoke.
  }
}

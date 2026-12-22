import type { Emulator } from "emulate";
import type * as z from "zod";

const BODY_PREVIEW_LENGTH = 300;

export interface SeededEmulator<Context> {
  emulator: Emulator;
  context: Context;
}

export function loopbackOrigin(emulatorUrl: string): string {
  const url = new URL(emulatorUrl);
  url.hostname = "127.0.0.1";
  return url.origin;
}

export async function readJson<Schema extends z.ZodType>(
  response: Response,
  schema: Schema,
  what: string,
): Promise<z.infer<Schema>> {
  const text = await response.text();
  const preview = text.slice(0, BODY_PREVIEW_LENGTH);

  if (!response.ok) {
    throw new Error(`${what} answered ${response.status}: ${preview}`);
  }

  let body: unknown;

  try {
    body = JSON.parse(text);
  } catch (err) {
    throw new Error(`${what} answered a body that isn't JSON: ${preview}`, { cause: err });
  }

  const parsed = schema.safeParse(body);

  if (!parsed.success) {
    throw new Error(`${what} answered an unexpected shape: ${parsed.error.message}`);
  }

  return parsed.data;
}

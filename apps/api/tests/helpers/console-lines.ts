import { format } from "node:util";
import { vi } from "vitest";
import * as z from "zod";

const CONSOLE_METHODS = ["log", "info", "warn", "error"] as const;

const LoggedLineSchema = z.looseObject({ message: z.string() });

export type LoggedLine = z.infer<typeof LoggedLineSchema>;

export async function captureConsoleLines(send: () => unknown): Promise<string[]> {
  const spies = CONSOLE_METHODS.map((method) =>
    vi.spyOn(console, method).mockImplementation(() => undefined),
  );

  try {
    await send();
    return spies.flatMap((spy) => spy.mock.calls.map((args) => format(...args)));
  } finally {
    for (const spy of spies) {
      spy.mockRestore();
    }
  }
}

function parsedLine(line: string): LoggedLine | null {
  try {
    return LoggedLineSchema.safeParse(JSON.parse(line)).data ?? null;
  } catch {
    return null;
  }
}

export function loggedLines(lines: readonly string[], message: string): LoggedLine[] {
  return lines.flatMap((line) => {
    const parsed = parsedLine(line);
    return parsed?.message === message ? [parsed] : [];
  });
}

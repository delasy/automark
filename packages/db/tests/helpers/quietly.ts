import { vi } from "vitest";

export async function quietly<T>(run: () => Promise<T>): Promise<T> {
  const adapterLog = vi.spyOn(console, "error").mockImplementation(() => undefined);

  try {
    return await run();
  } finally {
    adapterLog.mockRestore();
  }
}

export interface JsonBody {
  bodyUsed: boolean;
  json(): Promise<unknown>;
}

export async function readJsonBodyOrNull(message: JsonBody): Promise<unknown> {
  if (message.bodyUsed) {
    throw new Error("the body was already read");
  }

  try {
    const parsed: unknown = await message.json();
    return parsed;
  } catch {
    return null;
  }
}

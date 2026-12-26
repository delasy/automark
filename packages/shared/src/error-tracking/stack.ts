export type ErrorPlatform = "web:javascript" | "node:javascript";

export interface ExceptionFrame {
  platform: ErrorPlatform;
  filename: string;
  function: string;
  lineno: number;
  colno: number;
  in_app: boolean;
  chunk_id?: string;
}

export type ParsedFrame = Omit<ExceptionFrame, "platform" | "chunk_id">;

const MAX_STACK_LINES = 60;

const ANONYMOUS_FUNCTION = "?";

const V8_FRAME = /^\s*at (?:(.+?) \(|async )?(.+?):(\d+):(\d+)\)?\s*$/;

const GECKO_FRAME = /^\s*(.*?)@(.+?):(\d+):(\d+)\s*$/;

function isInApp(filename: string): boolean {
  return (
    !filename.includes("/node_modules/") &&
    !filename.startsWith("node:") &&
    !filename.startsWith("native")
  );
}

function parseLine(line: string): ParsedFrame | null {
  const match = V8_FRAME.exec(line) ?? GECKO_FRAME.exec(line);

  if (match === null) {
    return null;
  }

  const [, fn, rawFilename, lineno, colno] = match;
  const filename = String(rawFilename);

  return {
    filename,
    function: fn === undefined || fn === "" ? ANONYMOUS_FUNCTION : fn,
    lineno: Number(lineno),
    colno: Number(colno),
    in_app: isInApp(filename),
  };
}

export function parseStackFrames(stack: string | undefined): ParsedFrame[] {
  if (stack === undefined) {
    return [];
  }

  const frames: ParsedFrame[] = [];

  for (const line of stack.split("\n").slice(0, MAX_STACK_LINES)) {
    const frame = parseLine(line);

    if (frame !== null) {
      frames.push(frame);
    }
  }

  return frames.reverse();
}

let cachedChunkIds: Map<string, string> | undefined;

let cachedChunkKeyCount = -1;

function chunkIdEntries(): [string, string][] {
  const registry: unknown = Reflect.get(globalThis, "_posthogChunkIds");

  if (typeof registry !== "object" || registry === null) {
    return [];
  }

  return Object.entries(registry).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string",
  );
}

function filenameToChunkId(): Map<string, string> {
  const entries = chunkIdEntries();

  if (cachedChunkIds !== undefined && entries.length === cachedChunkKeyCount) {
    return cachedChunkIds;
  }

  const map = new Map<string, string>();

  for (const [stack, chunkId] of entries) {
    const frames = parseStackFrames(stack);
    const top = frames.at(-1);

    if (top !== undefined) {
      map.set(top.filename, chunkId);
    }
  }

  cachedChunkIds = map;
  cachedChunkKeyCount = entries.length;

  return map;
}

export function toExceptionFrames(
  frames: readonly ParsedFrame[],
  platform: ErrorPlatform,
): ExceptionFrame[] {
  const chunkIds = filenameToChunkId();

  return frames.map((frame) => {
    const chunkId = chunkIds.get(frame.filename);

    return chunkId === undefined
      ? { ...frame, platform }
      : { ...frame, platform, chunk_id: chunkId };
  });
}

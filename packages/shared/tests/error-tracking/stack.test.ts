import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import { parseStackFrames, toExceptionFrames } from "../../src/error-tracking/stack.js";

const CHUNK_REGISTRY = "_posthogChunkIds";

interface FrameInput {
  fn: string;
  file: string;
  lineno: number;
  colno: number;
}

const frameInput = fc.record({
  fn: fc.stringMatching(/^[A-Za-z_$][\w$.]{0,15}$/),
  file: fc.stringMatching(/^[a-z][a-z0-9-]{0,11}$/),
  lineno: fc.integer({ min: 1, max: 100_000 }),
  colno: fc.integer({ min: 1, max: 10_000 }),
});

function url(file: string): string {
  return `https://app.huglead.com/_next/static/chunks/${file}.js`;
}

function v8Line({ fn, file, lineno, colno }: FrameInput): string {
  return `    at ${fn} (${url(file)}:${lineno}:${colno})`;
}

function geckoLine({ fn, file, lineno, colno }: FrameInput): string {
  return `${fn}@${url(file)}:${lineno}:${colno}`;
}

function expectedFrames(inputs: readonly FrameInput[]) {
  return inputs
    .map(({ fn, file, lineno, colno }) => ({
      filename: url(file),
      function: fn,
      lineno,
      colno,
      in_app: true,
    }))
    .reverse();
}

describe("parseStackFrames", () => {
  it("reads V8 and Gecko stacks back oldest call first", () => {
    fc.assert(
      fc.property(
        fc.array(frameInput, { maxLength: 20 }),
        fc.constantFrom(v8Line, geckoLine),
        (inputs, render) => {
          const stack = ["TypeError: boom", ...inputs.map(render)].join("\n");

          expect(parseStackFrames(stack)).toEqual(expectedFrames(inputs));
        },
      ),
    );
  });

  it("names an anonymous V8 or Gecko frame ?", () => {
    const stack = [
      "    at https://app.huglead.com/a.js:1:2",
      "@https://app.huglead.com/b.js:3:4",
    ].join("\n");

    expect(parseStackFrames(stack).map((frame) => frame.function)).toEqual(["?", "?"]);
  });

  it("leaves async out of the filename of an anonymous V8 frame", () => {
    const stack = [
      "    at async https://app.huglead.com/a.js:1:2",
      "    at async load (https://app.huglead.com/b.js:3:4)",
    ].join("\n");

    expect(
      parseStackFrames(stack).map((frame) => ({ filename: frame.filename, fn: frame.function })),
    ).toEqual([
      { filename: "https://app.huglead.com/b.js", fn: "async load" },
      { filename: "https://app.huglead.com/a.js", fn: "?" },
    ]);
  });

  it("marks dependency, Node built-in and native frames as not in the app", () => {
    const stack = [
      "    at mine (file:///app/dist/index.js:1:1)",
      "    at route (file:///app/node_modules/hono/dist/hono.js:2:2)",
      "    at process.processTicksAndRejections (node:internal/process/task_queues:95:5)",
      "    at Array.forEach (native:3:3)",
    ].join("\n");

    expect(parseStackFrames(stack).map(({ filename, in_app }) => ({ filename, in_app }))).toEqual([
      { filename: "native", in_app: false },
      { filename: "node:internal/process/task_queues", in_app: false },
      { filename: "file:///app/node_modules/hono/dist/hono.js", in_app: false },
      { filename: "file:///app/dist/index.js", in_app: true },
    ]);
  });

  it("skips lines that aren't frames", () => {
    const stack = [
      "Error: boom",
      "    at mine (https://app.huglead.com/a.js:1:2)",
      "    at <anonymous>",
      "    at Array.map (native)",
      "",
      "garbage",
    ].join("\n");

    expect(parseStackFrames(stack)).toEqual([
      {
        filename: "https://app.huglead.com/a.js",
        function: "mine",
        lineno: 1,
        colno: 2,
        in_app: true,
      },
    ]);
  });

  it("reads only the first 60 lines of a stack", () => {
    const lines = Array.from(
      { length: 70 },
      (_, index) => `    at fn${index + 1} (https://app.huglead.com/f${index + 1}.js:1:1)`,
    );

    const frames = parseStackFrames(lines.join("\n"));

    expect(frames).toHaveLength(60);
    expect(frames.at(-1)?.function).toBe("fn1");
    expect(frames[0]?.function).toBe("fn60");
  });

  it("returns no frames for a missing stack", () => {
    expect(parseStackFrames(undefined)).toEqual([]);
  });
});

describe("toExceptionFrames", () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, CHUNK_REGISTRY);
  });

  function injectedStack(filename: string): string {
    return `Error\n    at ${filename}:1:1\n    at loader (https://app.huglead.com/loader.js:9:9)`;
  }

  const appFrame = {
    filename: "https://app.huglead.com/app.js",
    function: "render",
    lineno: 4,
    colno: 2,
    in_app: true,
  };
  const vendorFrame = { ...appFrame, filename: "https://app.huglead.com/vendor.js" };

  it("adds the platform and no chunk id without a chunk registry", () => {
    expect(toExceptionFrames([appFrame], "web:javascript")).toEqual([
      { ...appFrame, platform: "web:javascript" },
    ]);
  });

  it.each([null, "not a registry"])("ignores a registry that isn't an object (%j)", (registry) => {
    Reflect.set(globalThis, CHUNK_REGISTRY, registry);

    expect(toExceptionFrames([appFrame], "node:javascript")).toEqual([
      { ...appFrame, platform: "node:javascript" },
    ]);
  });

  it("sets chunk_id from the registry entry whose stack's top frame names the file", () => {
    Reflect.set(globalThis, CHUNK_REGISTRY, {
      [injectedStack(appFrame.filename)]: "chunk-app",
      [injectedStack(vendorFrame.filename)]: 7,
      "no frames in this key": "chunk-orphan",
    });

    expect(toExceptionFrames([appFrame, vendorFrame], "web:javascript")).toEqual([
      { ...appFrame, platform: "web:javascript", chunk_id: "chunk-app" },
      { ...vendorFrame, platform: "web:javascript" },
    ]);
  });

  it("picks up chunks registered after an earlier lookup", () => {
    const registry: Record<string, string> = {
      [injectedStack(appFrame.filename)]: "chunk-app",
    };
    Reflect.set(globalThis, CHUNK_REGISTRY, registry);

    expect(toExceptionFrames([vendorFrame], "web:javascript")).toEqual([
      { ...vendorFrame, platform: "web:javascript" },
    ]);
    expect(toExceptionFrames([appFrame], "web:javascript")).toEqual([
      { ...appFrame, platform: "web:javascript", chunk_id: "chunk-app" },
    ]);

    registry[injectedStack(vendorFrame.filename)] = "chunk-vendor";

    expect(toExceptionFrames([appFrame, vendorFrame], "web:javascript")).toEqual([
      { ...appFrame, platform: "web:javascript", chunk_id: "chunk-app" },
      { ...vendorFrame, platform: "web:javascript", chunk_id: "chunk-vendor" },
    ]);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { parseEnv } from "../src/parse-env.js";

const schema = z.object({
  FOO: z.string().min(1),
  PORT: z.coerce.number().int().positive(),
});

describe("parseEnv", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns the parsed object when the source matches the schema", () => {
    const result = parseEnv(schema, { FOO: "bar", PORT: "4000" });

    expect(result).toEqual({ FOO: "bar", PORT: 4000 });
  });

  it("throws and logs treeified errors when the source is invalid", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(() => parseEnv(schema, { FOO: "", PORT: "not-a-number" })).toThrow(
      /Invalid environment variables/,
    );
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0]?.[0]).toBe("Invalid environment variables:");
  });
});

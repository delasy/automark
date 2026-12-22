import { describe, expect, it } from "vitest";
import { httpStatus } from "../../src/constants/http-status.constant.js";
import { readJsonBodyOrNull } from "../../src/utils/json-body.util.js";

function failingMidRead(): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(new TextEncoder().encode('{"error":'));
      controller.error(new Error("connection reset"));
    },
  });
}

describe("readJsonBodyOrNull", () => {
  it("parses a JSON response body", async () => {
    const response = new Response(JSON.stringify({ error: { code: "rate_limited" } }));

    expect(await readJsonBodyOrNull(response)).toEqual({
      error: { code: "rate_limited" },
    });
  });

  it("parses a JSON request body", async () => {
    const request = new Request("https://durable-object.invalid/wake", {
      body: JSON.stringify({ action: "wake" }),
      method: "POST",
    });

    expect(await readJsonBodyOrNull(request)).toEqual({ action: "wake" });
  });

  it("reads a body that isn't JSON as null", async () => {
    const response = new Response("<html>Bad gateway</html>", { status: httpStatus.BAD_GATEWAY });

    expect(await readJsonBodyOrNull(response)).toBeNull();
  });

  it("reads an empty body as null", async () => {
    expect(
      await readJsonBodyOrNull(new Response(null, { status: httpStatus.INTERNAL_SERVER_ERROR })),
    ).toBeNull();
  });

  it("reads a body whose stream fails mid-read as null", async () => {
    const response = new Response(failingMidRead(), { status: httpStatus.INTERNAL_SERVER_ERROR });

    expect(await readJsonBodyOrNull(response)).toBeNull();
  });

  it("rejects a body something already read", async () => {
    const response = new Response(JSON.stringify({ ok: true }));
    await response.text();

    await expect(readJsonBodyOrNull(response)).rejects.toThrow("the body was already read");
  });
});

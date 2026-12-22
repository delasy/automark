import { httpStatus } from "@automark/shared/constants";
import { describe, expect, it, vi } from "vitest";
import { discardBody } from "../../../src/lib/http-body.js";

function watchedBody() {
  const cancel = vi.fn();
  return { body: new ReadableStream<Uint8Array>({ cancel }), cancel };
}

function erroredBody(): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.error(new Error("connection reset"));
    },
  });
}

describe("discardBody", () => {
  it("does nothing for an answer with no body", async () => {
    await expect(
      discardBody(new Response(null, { status: httpStatus.NO_CONTENT })),
    ).resolves.toBeUndefined();
  });

  it("cancels a body the caller won't read", async () => {
    const { body, cancel } = watchedBody();

    await discardBody(new Response(body, { status: httpStatus.INTERNAL_SERVER_ERROR }));

    expect(cancel).toHaveBeenCalledOnce();
  });

  it("ignores the rejection an errored body's cancel() gives", async () => {
    const body = erroredBody();
    await expect(body.cancel()).rejects.toThrow("connection reset");

    await expect(discardBody({ body })).resolves.toBeUndefined();
  });

  it("rejects a body a reader still holds, and leaves it uncancelled", async () => {
    const { body, cancel } = watchedBody();
    body.getReader();

    await expect(discardBody({ body })).rejects.toThrow("a locked body can't be discarded");

    expect(cancel).not.toHaveBeenCalled();
  });
});

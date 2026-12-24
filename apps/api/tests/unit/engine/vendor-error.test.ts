import { describe, expect, it } from "vitest";
import { VendorError } from "../../../src/engine/vendor-error.js";

describe("VendorError", () => {
  it("reads what the vendor did not say as null", () => {
    const error = new VendorError("context.dev timed out", {
      provider: "context_dev",
      retryable: true,
    });

    expect(error).toMatchObject({
      name: "VendorError",
      message: "context.dev timed out",
      provider: "context_dev",
      retryable: true,
      code: null,
      status: null,
      retryAfterSeconds: null,
    });
  });
});

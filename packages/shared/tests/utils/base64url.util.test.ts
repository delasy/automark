import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fromBase64Url } from "../../src/utils/base64url.util.js";

describe("fromBase64Url", () => {
  it("decodes any bytes encoded as unpadded base64url", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 64 }), (bytes) => {
        const encoded = Buffer.from(bytes).toString("base64url");

        expect([...fromBase64Url(encoded)]).toEqual([...bytes]);
      }),
    );
  });
});

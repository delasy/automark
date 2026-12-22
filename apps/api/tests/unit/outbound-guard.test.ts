import { describe, expect, it } from "vitest";
import { takeRefusedRequests } from "../helpers/outbound-guard.js";

describe("outbound guard outside the emulator suites", () => {
  it("refuses a request to a host off loopback before it leaves the process and names the URL", async () => {
    const url = "https://sandbox-api.paddle.invalid/prices?product_id=pro_live";

    await expect(fetch(url)).rejects.toThrow(url);
    expect(takeRefusedRequests()).toEqual([url]);
  });
});

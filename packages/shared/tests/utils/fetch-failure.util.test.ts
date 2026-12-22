import { describe, expect, it } from "vitest";
import { isBrowserFetchFailure } from "../../src/utils/fetch-failure.util.js";

describe("isBrowserFetchFailure", () => {
  it("matches the TypeError the browser rejects an in-flight fetch with on teardown", () => {
    expect(isBrowserFetchFailure(new TypeError("Failed to fetch"))).toBe(true);
  });

  it("matches an AbortError raised outside our own AbortController", () => {
    const abort = new Error("The operation was aborted.");
    abort.name = "AbortError";

    expect(isBrowserFetchFailure(abort)).toBe(true);
  });

  it("does not match the non-2xx consent-region error", () => {
    expect(isBrowserFetchFailure(new Error("Failed to load the consent region (status 500)"))).toBe(
      false,
    );
  });

  it("does not match non-Error rejections", () => {
    expect(isBrowserFetchFailure("Failed to fetch")).toBe(false);
    expect(isBrowserFetchFailure(undefined)).toBe(false);
  });
});

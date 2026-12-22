import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetCloudflareFakes, waitUntilPromises } from "../../helpers/cloudflare-workers.js";

const { mockCaptureException } = vi.hoisted(() => ({ mockCaptureException: vi.fn() }));

vi.mock("../../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/lib/error-reporting.js")>()),
  reportError: mockCaptureException,
}));

const { runInBackground } = await import("../../../src/lib/background.js");

beforeEach(() => {
  mockCaptureException.mockReset();
  resetCloudflareFakes();
});

describe("runInBackground", () => {
  it("registers the promise with waitUntil so the invocation is not cancelled under it", async () => {
    runInBackground(Promise.resolve("done"), { op: "test" });

    expect(waitUntilPromises).toHaveLength(1);
    await Promise.all(waitUntilPromises);
    expect(mockCaptureException).not.toHaveBeenCalled();
  });

  it("reports a rejection to error tracking with the caller's extra instead of surfacing it", async () => {
    const err = new Error("poke failed");

    runInBackground(Promise.reject(err), { op: "posthog-capture", userId: "u_1" });
    await Promise.all(waitUntilPromises);

    expect(mockCaptureException).toHaveBeenCalledWith(err, {
      extra: { op: "posthog-capture", userId: "u_1" },
    });
  });
});

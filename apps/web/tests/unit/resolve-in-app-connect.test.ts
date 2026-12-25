import { httpStatus } from "@huglead/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveInAppConnectRoute } from "../../src/middlewares/resolve-last-organization";

const { reportError } = vi.hoisted(() => ({ reportError: vi.fn() }));

vi.mock("next/headers", () => ({ cookies: () => Promise.resolve("session=abc") }));
vi.mock("../../src/env/client", () => ({
  clientEnv: { NEXT_PUBLIC_API_URL: "https://api.huglead.com" },
}));
vi.mock("../../src/lib/error-reporting", () => ({ reportError }));

const apiFetch = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", apiFetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  apiFetch.mockReset();
  reportError.mockReset();
});

describe("resolveInAppConnectRoute", () => {
  it.each([true, false])(
    "opens Connect of the last organization when onboardingRequired is %s",
    async (onboardingRequired) => {
      apiFetch.mockResolvedValue(
        Response.json({
          data: { organization: { onboardingRequired, slug: "acme" } },
          success: true,
        }),
      );

      expect(await resolveInAppConnectRoute()).toBe("/acme/connect");
    },
  );

  it("stays public for a user without an organization or with a refused session", async () => {
    apiFetch.mockResolvedValueOnce(Response.json({ data: { organization: null }, success: true }));
    expect(await resolveInAppConnectRoute()).toBeNull();

    apiFetch.mockResolvedValueOnce(Response.json({}, { status: httpStatus.UNAUTHORIZED }));
    expect(await resolveInAppConnectRoute()).toBeNull();
    expect(reportError).not.toHaveBeenCalled();
  });

  it("gives up on an api that never answers, and reports it", async () => {
    const deadline = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal);
    apiFetch.mockImplementation(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("timed out")));
        }),
    );

    const route = resolveInAppConnectRoute();
    await vi.waitFor(() => expect(apiFetch).toHaveBeenCalled());
    deadline.abort();

    expect(await route).toBeNull();
    expect(reportError).toHaveBeenCalledOnce();
  });
});

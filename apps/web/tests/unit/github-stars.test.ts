import { httpStatus } from "@huglead/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchStarCount,
  formatStarCount,
  loadStarCount,
  shownStarCount,
  starButtonLabel,
  StarCountUnavailableError,
} from "../../src/lib/github-stars";

const cache = vi.hoisted(() => ({
  read: vi.fn<(load: () => Promise<number>) => Promise<number>>(),
}));

vi.mock("next/cache", () => ({
  unstable_cache: (load: () => Promise<number>) => () => cache.read(load),
}));

const github = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", github);
  cache.read.mockImplementation((load) => load());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("fetchStarCount", () => {
  it("asks GitHub for the repository, by name and with a deadline", async () => {
    github.mockResolvedValueOnce(Response.json({ full_name: "x", stargazers_count: 1234 }));

    await expect(fetchStarCount()).resolves.toBe(1234);

    const [url, init] = github.mock.calls[0] ?? [];
    expect(url).toBe("https://api.github.com/repos/huglead/huglead");
    expect(new Headers(init?.headers).get("User-Agent")).toBe("huglead-web");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    ["a rate limit", new Response("{}", { status: httpStatus.FORBIDDEN })],
    ["a body without a count", Response.json({ message: "Moved" })],
    ["a count that is no count", Response.json({ stargazers_count: -1 })],
    ["a body that is not JSON", new Response("<html>")],
  ])("throws on %s, so the last good count stays", async (_case, response) => {
    github.mockResolvedValueOnce(response);

    await expect(fetchStarCount()).rejects.toBeInstanceOf(StarCountUnavailableError);
  });
});

describe("loadStarCount", () => {
  it("answers the count", async () => {
    github.mockResolvedValueOnce(Response.json({ stargazers_count: 7 }));

    await expect(loadStarCount()).resolves.toBe(7);
  });

  it("answers null when GitHub cannot be reached and no count is known", async () => {
    github.mockRejectedValueOnce(new TypeError("fetch failed"));

    await expect(loadStarCount()).resolves.toBeNull();
  });

  it("lets a failure that is not GitHub's through", async () => {
    const failure = new Error("The cache is broken");
    cache.read.mockRejectedValueOnce(failure);

    await expect(loadStarCount()).rejects.toBe(failure);
  });
});

describe("the star button's words", () => {
  it.each([
    [null, null],
    [0, null],
    [99, null],
    [100, 100],
  ])("shows a count of %s as %s, since a tiny one says little", (count, shown) => {
    expect(shownStarCount(count)).toBe(shown);
  });

  it.each([
    [0, "0"],
    [999, "999"],
    [1000, "1k"],
    [1249, "1.2k"],
    [1299, "1.2k"],
    [12_345, "12k"],
    [1_200_000, "1.2m"],
  ])("writes %i as %s", (count, text) => {
    expect(formatStarCount(count)).toBe(text);
  });

  it("names the button, with the count when there is one", () => {
    expect(starButtonLabel(null)).toBe("Star Huglead on GitHub");
    expect(starButtonLabel(1250)).toBe("Star Huglead on GitHub, 1.2k stars");
  });
});

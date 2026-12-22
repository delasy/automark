import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/env/client", () => ({
  clientEnv: { NEXT_PUBLIC_API_URL: "https://api.automark.example" },
}));

const authFetch = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({})));

beforeEach(() => {
  vi.stubGlobal("fetch", authFetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
  authFetch.mockClear();
});

function requestedUrl(): string {
  const [input] = authFetch.mock.calls[0] ?? [];

  if (input === undefined) {
    throw new Error("no auth request was sent");
  }

  return input instanceof Request ? input.url : String(input);
}

describe("auth client", () => {
  it("sends password sign-ins to the API's auth routes", async () => {
    const { signIn } = await import("../../src/lib/auth-client");

    await signIn.email({ email: "ada@automark.example", password: "correct horse" });

    expect(requestedUrl()).toBe("https://api.automark.example/api/auth/sign-in/email");
  });

  it("sends magic link requests through the magic link plugin", async () => {
    const { signIn } = await import("../../src/lib/auth-client");

    await signIn.magicLink({ email: "ada@automark.example" });

    expect(requestedUrl()).toBe("https://api.automark.example/api/auth/sign-in/magic-link");
  });
});

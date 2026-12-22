import { betterAuth } from "better-auth";
import { memoryAdapter, type MemoryDB } from "better-auth/adapters/memory";
import { magicLink } from "better-auth/plugins";
import { describe, expect, it } from "vitest";
import {
  buildLoginLink,
  generateToken,
  magicLinkIdentifier,
  magicLinkValue,
} from "../../src/seed/login-link.js";

const BASE_URL = "http://localhost:4000";
const APP_URL = "http://localhost:3000";
const EMAIL = "qa-login-link@example.com";
const NAME = "qa-login-link";
const NOW = new Date("2026-04-01T00:00:00.000Z");

function createAuthWithMintedLink(token: string) {
  const db: MemoryDB = {
    user: [
      {
        id: "u_1",
        email: EMAIL,
        name: NAME,
        emailVerified: true,
        image: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
    session: [],
    account: [],
    verification: [
      {
        id: "v_1",
        identifier: magicLinkIdentifier(token),
        value: magicLinkValue(EMAIL, NAME),
        expiresAt: new Date(Date.now() + 60_000),
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
  };

  const auth = betterAuth({
    baseURL: BASE_URL,
    secret: "login-link-test-secret-at-least-32-chars",
    database: memoryAdapter(db),
    plugins: [
      magicLink({ disableSignUp: true, storeToken: "hashed", sendMagicLink: async () => {} }),
    ],
  });

  return { auth, db };
}

describe("buildLoginLink", () => {
  it("points at better-auth's magic-link verify endpoint with a dashboard callback", () => {
    const link = new URL(buildLoginLink("tok", BASE_URL, APP_URL));

    expect(link.origin + link.pathname).toBe(`${BASE_URL}/api/auth/magic-link/verify`);
    expect(link.searchParams.get("token")).toBe("tok");
    expect(link.searchParams.get("callbackURL")).toBe(`${APP_URL}/dashboard`);
  });
});

describe("minted magic-link rows", () => {
  it("are accepted by better-auth's magic-link verify and open a session", async () => {
    const token = generateToken();
    const { auth, db } = createAuthWithMintedLink(token);

    const result = await auth.api.magicLinkVerify({ query: { token }, headers: new Headers() });

    expect(result.user.email).toBe(EMAIL);
    expect(result.session.userId).toBe("u_1");
    expect(db.verification).toHaveLength(0);
  });

  it("are rejected for a token that was not minted", async () => {
    const { auth } = createAuthWithMintedLink(generateToken());

    await expect(
      auth.api.magicLinkVerify({ query: { token: generateToken() }, headers: new Headers() }),
    ).rejects.toThrow();
  });
});

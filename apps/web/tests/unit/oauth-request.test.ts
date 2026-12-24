import { routes } from "@huglead/shared/constants";
import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { authorizeUrl, isWebAddress, readConsentRequest } from "../../src/lib/oauth-request";

vi.mock("../../src/env/client", () => ({
  clientEnv: { NEXT_PUBLIC_API_URL: "https://api.huglead.test" },
}));

const AUTHORIZE = "https://api.huglead.test/api/auth/oauth2/authorize";
const SIGNATURE_PARAMS = ["sig", "exp", "ba_iat", "ba_param", "ba_pl"];

type Param = [string, string];

const passedOn = fc.tuple(
  fc
    .oneof(fc.constantFrom("resource", "scope", "state", "redirect_uri"), fc.string())
    .filter((name) => ![...SIGNATURE_PARAMS, "client_id", "max_age", "prompt"].includes(name)),
  fc.string(),
);
const dropped = fc.tuple(fc.constantFrom(...SIGNATURE_PARAMS, "max_age"), fc.string());

function sentTo(target: string | null): { address: string; params: Param[] } {
  const url = new URL(target ?? "");

  return { address: `${url.origin}${url.pathname}`, params: [...url.searchParams] };
}

function promptSentFor(prompt: string): string | null {
  const target = authorizeUrl(new URLSearchParams({ client_id: "abc", prompt }));

  return new URL(target ?? "").searchParams.get("prompt");
}

function consentQuery(params: Record<string, string>): URLSearchParams {
  return new URLSearchParams({
    client_id: "abc",
    redirect_uri: "https://claude.ai/api/mcp/auth_callback",
    sig: "signed",
    ...params,
  });
}

function returnsTo(redirectUri: string): string | undefined {
  return readConsentRequest(consentQuery({ redirect_uri: redirectUri }))?.returnsTo;
}

describe("authorizeUrl", () => {
  it("always asks our own api, dropping the signature and max_age and keeping the rest in order, repeats included", () => {
    fc.assert(
      fc.property(fc.array(fc.oneof(passedOn, dropped)), (params) => {
        const query = new URLSearchParams([["client_id", "abc"], ...params]);
        const kept = params.filter(([name]) => ![...SIGNATURE_PARAMS, "max_age"].includes(name));

        expect(sentTo(authorizeUrl(query))).toEqual({
          address: AUTHORIZE,
          params: [...new URLSearchParams([["client_id", "abc"], ...kept])],
        });
      }),
    );
  });

  it.each<[string, string | null]>([
    ["login", null],
    ["create", null],
    ["login consent", "consent"],
    ["consent create login", "consent"],
    ["\tlogin", null],
    ["consent", "consent"],
  ])("never asks for another sign-in: prompt %j becomes %j", (prompt, sent) => {
    expect(promptSentFor(prompt)).toBe(sent);
  });

  it.each(["", "client_id=", "redirect_uri=https%3A%2F%2Fclaude.ai%2Fcb"])(
    "has no address for %j, which names no client",
    (query) => {
      expect(authorizeUrl(new URLSearchParams(query))).toBeNull();
    },
  );
});

describe("readConsentRequest", () => {
  it("restarts at our sign-in page with the same request, without its signature", () => {
    const query = consentQuery({ exp: "1", ba_iat: "2", ba_pl: "3", state: "a b" });
    query.append("ba_param", "client_id");
    query.append("ba_param", "state");
    query.append("resource", "https://api.huglead.test/mcp");
    query.append("resource", "https://api.huglead.test/other");

    const restart = new URL(readConsentRequest(query)?.restartPath ?? "", "https://huglead.test");

    expect(restart.pathname).toBe(routes.oauthSignIn);
    expect([...restart.searchParams]).toEqual([
      ["client_id", "abc"],
      ["redirect_uri", "https://claude.ai/api/mcp/auth_callback"],
      ["state", "a b"],
      ["resource", "https://api.huglead.test/mcp"],
      ["resource", "https://api.huglead.test/other"],
    ]);
  });

  it.each([
    ["https://claude.ai/api/mcp/auth_callback", "claude.ai"],
    ["https://claude.ai:8443/callback", "claude.ai:8443"],
    ["https://claude.ai@elsewhere.example/callback", "elsewhere.example"],
    ["https://localhost.elsewhere.example/callback", "localhost.elsewhere.example"],
    ["https://127.0.0.1.elsewhere.example/callback", "127.0.0.1.elsewhere.example"],
    ["https://127.elsewhere.example/callback", "127.elsewhere.example"],
  ])("shows the real host of %s", (redirectUri, host) => {
    expect(returnsTo(redirectUri)).toBe(host);
  });

  it("never shows a host written with lookalike letters as the name it imitates", () => {
    expect(returnsTo("https://\u0441laude.ai/callback")).toMatch(/^xn--/u);
  });

  it.each([
    "http://localhost:43111/callback",
    "http://127.0.0.1:43111/callback",
    "http://127.8.8.8/callback",
    "http://[::1]:43111/callback",
  ])("shows %s as an app on this computer", (redirectUri) => {
    expect(returnsTo(redirectUri)).toBe("an app on this computer");
  });

  it.each([
    ["cursor://anysphere.cursor-mcp/oauth/callback", "cursor://anysphere.cursor-mcp"],
    ["com.example.assistant:/callback", "com.example.assistant://"],
    ["googlechromes://elsewhere.example/callback", "googlechromes://elsewhere.example"],
    ["x-safari-https://claude.ai@elsewhere.example/cb", "x-safari-https://elsewhere.example"],
  ])("shows where the app link %s leads", (redirectUri, link) => {
    expect(returnsTo(redirectUri)).toBe(`an app on this computer (${link})`);
  });

  it.each(["client_id", "redirect_uri", "sig"])("is incomplete without %s", (name) => {
    const query = consentQuery({});
    query.delete(name);

    expect(readConsentRequest(query)).toBeNull();
  });

  it("is incomplete when the return address is not an address", () => {
    expect(readConsentRequest(consentQuery({ redirect_uri: "claude.ai" }))).toBeNull();
  });
});

describe("isWebAddress", () => {
  it("tells a page from an app link", () => {
    expect(isWebAddress("https://claude.ai/callback?code=1")).toBe(true);
    expect(isWebAddress("http://127.0.0.1:43111/callback")).toBe(true);
    expect(isWebAddress("cursor://anysphere.cursor-mcp/callback?code=1")).toBe(false);
  });
});

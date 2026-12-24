import { httpStatus } from "@huglead/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { fetchAssistant, sendConsentDecision } from "../../src/lib/oauth-consent";

vi.mock("../../src/env/client", () => ({
  clientEnv: { NEXT_PUBLIC_API_URL: "https://api.huglead.test" },
}));

const SIGNED_REQUEST = "client_id=abc&state=a%20b&resource=one&resource=two&sig=x%2By%3D";

const DecisionBodySchema = z.object({ accept: z.boolean(), oauth_query: z.string() });

const browser = { location: { href: "" } };

// The auth client keeps the fetch it finds when its module loads.
const api = vi.hoisted(() => {
  const mock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

function answer(body: unknown, status: number = httpStatus.OK): void {
  api.mockResolvedValue(Response.json(body, { status }));
}

function sentRequest(): { body: unknown; url: string } {
  const [url, init] = api.mock.calls[0] ?? [];

  return { body: typeof init?.body === "string" ? JSON.parse(init.body) : null, url: String(url) };
}

beforeEach(() => {
  browser.location.href = "";
  vi.stubGlobal("window", browser);
});

afterEach(() => {
  vi.unstubAllGlobals();
  api.mockReset();
});

describe("fetchAssistant", () => {
  it("asks for the client's public details", async () => {
    answer({ client_id: "https://claude.ai/client.json", client_name: "Claude" });

    expect(await fetchAssistant("https://claude.ai/client.json")).toEqual({ name: "Claude" });
    expect(sentRequest().url).toBe(
      "https://api.huglead.test/api/auth/oauth2/public-client?client_id=https%3A%2F%2Fclaude.ai%2Fclient.json",
    );
  });

  it("cuts a long name at 60 characters and drops characters that reorder or hide text", async () => {
    answer({ client_name: `\u202EClaude\u200B${"x".repeat(100)}` });

    expect(await fetchAssistant("abc")).toEqual({ name: `Claude${"x".repeat(54)}` });
  });

  it.each([{}, { client_name: null }, { client_name: " \u200B " }])(
    "calls a client that gives no name an assistant: %j",
    async (details) => {
      answer(details);

      expect(await fetchAssistant("abc")).toEqual({ name: "an assistant" });
    },
  );

  it.each([
    [httpStatus.NOT_FOUND, "not_found"],
    [httpStatus.BAD_REQUEST, "invalid_client"],
  ])("finds no assistant when the api answers %i", async (status, error) => {
    answer({ error }, status);

    expect(await fetchAssistant("abc")).toBeNull();
  });

  it("fails on any other answer, so the page can offer a retry", async () => {
    answer({}, httpStatus.INTERNAL_SERVER_ERROR);

    await expect(fetchAssistant("abc")).rejects.toMatchObject({
      status: httpStatus.INTERNAL_SERVER_ERROR,
    });
  });
});

describe("sendConsentDecision", () => {
  it.each([true, false])(
    "sends the decision (accept: %s) with the request as received, and leaves for the answer's address",
    async (accept) => {
      const url = "https://claude.ai/callback?code=one-time";
      answer({ redirect: true, url });

      expect(await sendConsentDecision(accept, SIGNED_REQUEST)).toBe("leaving");
      expect(browser.location.href).toBe(url);

      const { body, url: address } = sentRequest();

      expect(address).toBe("https://api.huglead.test/api/auth/oauth2/consent");
      expect(DecisionBodySchema.parse(body)).toEqual({ accept, oauth_query: SIGNED_REQUEST });
    },
  );

  it("stays on the page when the answer opens an app", async () => {
    const url = "cursor://anysphere.cursor-mcp/callback?code=one-time";
    answer({ redirect: true, url });

    expect(await sendConsentDecision(true, SIGNED_REQUEST)).toBe("sentToApp");
    expect(browser.location.href).toBe(url);
  });

  it("reads a refused signature as an expired request", async () => {
    answer({ error: "invalid_signature" }, httpStatus.BAD_REQUEST);

    expect(await sendConsentDecision(true, SIGNED_REQUEST)).toBe("expired");
  });

  it("reads a 401 as an ended session", async () => {
    answer({ code: "UNAUTHORIZED", message: "Unauthorized" }, httpStatus.UNAUTHORIZED);

    expect(await sendConsentDecision(true, SIGNED_REQUEST)).toBe("signedOut");
  });

  it.each([
    ["another refusal", { error: "invalid_request" }, httpStatus.BAD_REQUEST],
    ["a server error", {}, httpStatus.INTERNAL_SERVER_ERROR],
  ])("fails on %s", async (_case, body, status) => {
    answer(body, status);

    await expect(sendConsentDecision(true, SIGNED_REQUEST)).rejects.toMatchObject({ status });
  });

  it.each([{ redirect: true }, { redirect: true, url: "" }, null])(
    "fails on an answer without an address and goes nowhere: %j",
    async (body) => {
      answer(body);

      await expect(sendConsentDecision(true, SIGNED_REQUEST)).rejects.toThrow("Invalid");
      expect(browser.location.href).toBe("");
    },
  );
});

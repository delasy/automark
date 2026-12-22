import { httpStatus } from "@automark/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { revokeGoogleToken } from "../../../src/lib/auth-google-revoke.js";

const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("revokeGoogleToken", () => {
  it("posts the token form-encoded to Google's revoke endpoint", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: httpStatus.OK }));

    await revokeGoogleToken("tok_abc");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(GOOGLE_REVOKE_URL);
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({ "Content-Type": "application/x-www-form-urlencoded" });
    expect(init?.body).toBe("token=tok_abc");
  });

  it("treats a 400 response as success because Google returns 400 for an already-invalid token", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: httpStatus.BAD_REQUEST }));

    await expect(revokeGoogleToken("tok_abc")).resolves.toBeUndefined();
  });

  it("throws when Google responds with a non-400 error status", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: httpStatus.SERVICE_UNAVAILABLE }));

    await expect(revokeGoogleToken("tok_abc")).rejects.toThrow(
      "Google token revocation failed with status 503",
    );
  });
});

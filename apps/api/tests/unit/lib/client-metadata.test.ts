import { httpStatus } from "@huglead/shared/constants";
import type { LookupAddress } from "node:dns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answerFetch, installFetchRoutes } from "../../helpers/fetch-routes.js";

const mockLookup = vi.hoisted(() => vi.fn<() => Promise<LookupAddress[]>>());

vi.mock("node:dns/promises", () => ({ lookup: mockLookup }));

const { fetchClientMetadataResource } = await import("../../../src/lib/client-metadata.js");

const DOCUMENT_URL = "https://assistant.example/oauth/client.json";

beforeEach(() => {
  installFetchRoutes();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchClientMetadataResource", () => {
  it("sends the caller's headers and hands a redirect back instead of following it", async () => {
    mockLookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    const requests = answerFetch(
      DOCUMENT_URL,
      () => new Response(null, { status: httpStatus.FOUND, headers: { location: "/other" } }),
    );

    const res = await fetchClientMetadataResource(DOCUMENT_URL, {
      headers: { accept: "application/json" },
      redirect: "follow",
    });

    expect(res.status).toBe(httpStatus.FOUND);
    expect(requests.map(({ redirect }) => redirect)).toEqual(["manual"]);
    expect(requests[0]?.headers.get("accept")).toBe("application/json");
  });

  it("gives up on a name lookup that outlasts the caller's time limit", async () => {
    mockLookup.mockReturnValue(new Promise(() => undefined));
    const requests = answerFetch(DOCUMENT_URL, () => Response.json({}));
    const limit = new AbortController();
    const fetched = fetchClientMetadataResource(DOCUMENT_URL, { signal: limit.signal });

    limit.abort(new Error("time limit"));

    await expect(fetched).rejects.toThrow("time limit");
    expect(requests).toEqual([]);
  });
});

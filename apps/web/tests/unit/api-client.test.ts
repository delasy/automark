import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServerApiClient } from "../../src/lib/api-client";

interface BindingEnv {
  API?: { fetch: typeof fetch };
}

const mocks = vi.hoisted(() => {
  const env: BindingEnv = {};
  return { env };
});

vi.mock("../../src/env/client", () => ({
  clientEnv: { NEXT_PUBLIC_API_URL: "https://api.huglead.com" },
}));
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env: mocks.env }) }));

const publicFetch = vi.fn<typeof fetch>();
const bindingFetch = vi.fn<typeof fetch>();

function requestOf(spy: typeof publicFetch): Request {
  const [input, init] = spy.mock.calls[0] ?? [];

  if (input === undefined) {
    throw new Error("no request was sent");
  }

  return new Request(input, init);
}

async function fetchOrganizations(cookie?: string | null): Promise<void> {
  await createServerApiClient(cookie).api.organizations.$get();
}

beforeEach(() => {
  publicFetch.mockResolvedValue(Response.json({}));
  bindingFetch.mockResolvedValue(Response.json({}));
  vi.stubGlobal("fetch", publicFetch);
  delete mocks.env.API;
});

afterEach(() => {
  vi.unstubAllGlobals();
  publicFetch.mockReset();
  bindingFetch.mockReset();
});

describe("createServerApiClient", () => {
  it("reaches the api through the API service binding on Workers, forwarding the cookie", async () => {
    vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });
    mocks.env.API = { fetch: bindingFetch };

    await fetchOrganizations("session=abc");

    expect(publicFetch).not.toHaveBeenCalled();
    const request = requestOf(bindingFetch);
    expect(request.url).toBe("https://api.huglead.com/api/organizations");
    expect(request.headers.get("cookie")).toBe("session=abc");
  });

  it("falls back to the public URL on Workers without an API binding", async () => {
    vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });

    await fetchOrganizations();

    expect(requestOf(publicFetch).url).toBe("https://api.huglead.com/api/organizations");
  });

  it("uses the public URL outside Workers, without a cookie when none is given", async () => {
    vi.stubGlobal("navigator", { userAgent: "Node.js" });
    mocks.env.API = { fetch: bindingFetch };

    await fetchOrganizations(null);

    expect(bindingFetch).not.toHaveBeenCalled();
    expect(requestOf(publicFetch).headers.get("cookie")).toBeNull();
  });
});

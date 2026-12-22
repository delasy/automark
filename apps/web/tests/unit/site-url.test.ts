import { routes } from "@automark/shared/constants";
import { describe, expect, it, vi } from "vitest";
import { canonicalPageMetadata, siteBaseUrl, siteUrl } from "../../src/lib/site-url";

vi.mock("../../src/env/client", () => ({
  clientEnv: { NEXT_PUBLIC_APP_URL: "https://automark.example//" },
}));

const BASE = "https://automark.example";

describe("siteUrl", () => {
  it("drops the app URL's trailing slashes and joins a path onto it", () => {
    expect(siteBaseUrl).toBe(BASE);
    expect(siteUrl("/")).toBe(BASE);
    expect(siteUrl(routes.pricing)).toBe(`${BASE}/pricing`);
  });
});

describe("canonicalPageMetadata", () => {
  it("sets the canonical URL and the site's Open Graph image", () => {
    const metadata = canonicalPageMetadata(routes.pricing);

    expect(metadata.alternates).toEqual({ canonical: `${BASE}/pricing` });
    expect(metadata.openGraph).toMatchObject({
      images: [{ height: 630, url: expect.stringMatching(/^\/images\/og\.jpg/), width: 1200 }],
      type: "website",
      url: `${BASE}/pricing`,
    });
  });
});

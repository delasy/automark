import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { profileImageSrc } from "../../src/utils/profile-image.util.js";

const CDN_ORIGINS = ["https://cdn.automark.example", "https://dev.cdn.automark.example"];

const cdnUrl = fc
  .tuple(fc.constantFrom(...CDN_ORIGINS), fc.webPath(), fc.webQueryParameters())
  .map(([origin, path, query]) => `${origin}${path}${query === "" ? "" : `?${query}`}`);

const lookalikeUrl = fc
  .tuple(
    fc.constantFrom(
      "http://cdn.automark.example",
      "https://cdn.automark.example:8443",
      "https://cdn.automark.example.evil.example",
      "https://evil-cdn.automark.example",
      "https://evil.example/https://cdn.automark.example",
    ),
    fc.webPath(),
  )
  .map(([host, path]) => `${host}${path}`);

const foreignUrl = fc.oneof(
  fc.webUrl().filter((url) => !CDN_ORIGINS.includes(new URL(url).origin)),
  lookalikeUrl,
);

describe("profileImageSrc", () => {
  it("renders any picture served from the first-party CDN", () => {
    fc.assert(
      fc.property(cdnUrl, (url) => {
        expect(profileImageSrc(url)).toBe(new URL(url).href);
      }),
    );
  });

  it("never renders a picture from any other host, so the browser never fetches it", () => {
    fc.assert(
      fc.property(foreignUrl, (url) => {
        expect(profileImageSrc(url)).toBeNull();
      }),
    );
  });

  it("renders the local preview of a picture the user just picked", () => {
    const preview = "blob:http://localhost:3000/5d1c0f2e-6a1b-4c3d-9e8f-0a1b2c3d4e5f";

    expect(profileImageSrc(preview)).toBe(preview);
  });

  it("falls back to initials when there is no picture or it is not a URL", () => {
    for (const image of [null, undefined, "", "not a url", "/avatars/u/me.png"]) {
      expect(profileImageSrc(image)).toBeNull();
    }
  });
});

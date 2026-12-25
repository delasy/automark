import { avatarAllowedMediaTypes } from "@huglead/shared/constants";
import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import type { StorageService } from "../../../src/services/storage.service.js";

vi.mock("../../../src/env.js", () => ({ env: { CDN_URL: "https://cdn.test/" } }));

const { publicImageUrl, PublicImages } =
  await import("../../../src/services/public-images.service.js");

function imagesIn(path: string): InstanceType<typeof PublicImages> {
  return new PublicImages(mockDeep<StorageService>(), { path, deleteReport: {} });
}

describe("PublicImages.keyOf", () => {
  it("finds the key in every address it gives out, and only for its own folder", () => {
    fc.assert(
      fc.property(
        fc.uuid(),
        fc.uuid(),
        fc.constantFrom(...avatarAllowedMediaTypes),
        (owner, other, mediaType) => {
          fc.pre(owner !== other);
          const key = imagesIn(`logos/${owner}`).newKey(mediaType);
          const url = publicImageUrl(key);

          expect(url).toBe(`https://cdn.test/${key}`);
          expect(imagesIn(`logos/${owner}`).keyOf(url)).toBe(key);
          expect(imagesIn(`logos/${other}`).keyOf(url)).toBeNull();
          expect(imagesIn(`avatars/${owner}`).keyOf(url)).toBeNull();
        },
      ),
    );
  });

  it.each([
    "https://cdn.test/logos/t_1/../t_2/a.png",
    "https://cdn.test/logos/t_1/..\\t_2\\a.png",
    "https://cdn.test/logos/t_1/%2e%2e/t_2/a.png",
    "https://cdn.test/logos/t_1/nested/a.png",
    "https://cdn.test/logos/t_1/..",
    "https://cdn.test/logos/t_1/",
    "https://cdn.test/logos/t_1/a.png?v=2",
    "https://cdn.test/logos/t_10/a.png",
    "https://cdn.test.evil.test/logos/t_1/a.png",
  ])("refuses %s, which is no file of the folder", (url) => {
    expect(imagesIn("logos/t_1").keyOf(url)).toBeNull();
  });
});

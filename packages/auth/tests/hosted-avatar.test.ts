import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { isHostedAvatarOrNone } from "../src/hosted-avatar.js";
import { HOSTED_AVATAR_URL_PREFIX } from "./support/auth-harness.js";

const CDN_HOST = new URL(HOSTED_AVATAR_URL_PREFIX).host;

const hostedImage = fc.webPath().map((path) => `${HOSTED_AVATAR_URL_PREFIX}${path.slice(1)}`);

const lookalikeOrigins = fc.constantFrom(
  `https://${CDN_HOST}.evil.example`,
  `http://${CDN_HOST}`,
  `https://${CDN_HOST}:8443`,
  `https://evil.example/https://${CDN_HOST}`,
);

const foreignImage = fc.oneof(
  fc.webUrl().filter((url) => !url.startsWith(HOSTED_AVATAR_URL_PREFIX)),
  fc.tuple(lookalikeOrigins, fc.webPath()).map(([origin, path]) => `${origin}${path}`),
  fc.string().filter((value) => !value.startsWith(HOSTED_AVATAR_URL_PREFIX)),
  fc.constantFrom("", "data:image/png;base64,AAAA"),
  fc.double(),
  fc.boolean(),
  fc.object(),
  fc.record({ href: hostedImage }),
  fc.array(hostedImage),
);

describe("isHostedAvatarOrNone", () => {
  it("accepts no picture and any picture under the avatar CDN prefix", () => {
    fc.assert(
      fc.property(fc.oneof(hostedImage, fc.constantFrom(null, undefined)), (image) => {
        expect(isHostedAvatarOrNone(image, HOSTED_AVATAR_URL_PREFIX)).toBe(true);
      }),
    );
  });

  it("refuses any other picture: foreign and lookalike hosts, scheme and port swaps, other strings and non-strings", () => {
    fc.assert(
      fc.property(foreignImage, (image) => {
        expect(isHostedAvatarOrNone(image, HOSTED_AVATAR_URL_PREFIX)).toBe(false);
      }),
    );
  });
});

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { canonicalProfileUrl, personKey, profileHash } from "../../../src/engine/person.js";

const signal = {
  authorHandle: "@Robin_Orbit",
  authorProfileUrl: "https://twitter.com/Robin_Orbit",
  companyDomain: "orbit.example",
  id: "signal-1",
  source: "x",
} as const;

describe("canonicalProfileUrl", () => {
  it.each([
    ["https://twitter.com/Robin_Orbit/status/1?s=20", "https://x.com/robin_orbit"],
    ["http://mobile.twitter.com/robin_orbit/", "https://x.com/robin_orbit"],
    ["https://www.x.com//robin_orbit#top", "https://x.com/robin_orbit"],
    ["https://old.reddit.com/u/Robin", "https://reddit.com/user/robin"],
    ["https://new.reddit.com/user/robin/comments/", "https://reddit.com/user/robin"],
    ["https://m.reddit.com/U/robin", "https://reddit.com/user/robin"],
    ["https://de.linkedin.com/in/Robin-Orbit/en?trk=x", "https://linkedin.com/in/robin-orbit"],
    ["https://www.linkedin.com/IN/ACoAAbCdEf/?trk=x", "https://linkedin.com/in/ACoAAbCdEf"],
    ["https://www.linkedin.com/in/ACwAAbCdEf/en", "https://linkedin.com/in/ACwAAbCdEf"],
    ["https://www.linkedin.com/in/AcoAAbCdEf", "https://linkedin.com/in/acoaabcdef"],
    ["https://www.linkedin.com/company/ACoAAbCdEf", "https://linkedin.com/company/acoaabcdef"],
    ["https://x.com/in/ACoAAbCdEf", "https://x.com/in"],
    ["https://www.linkedin.com/company/Orbit/posts", "https://linkedin.com/company/orbit"],
    ["HTTP://WWW.Forum.Example/Members/Robin//?tab=1#x", "https://forum.example/Members/Robin"],
    ["https://robin.example/", "https://robin.example"],
    ["https://www.example/", "https://www.example"],
  ])("turns %s into %s", (url, canonical) => {
    expect(canonicalProfileUrl(url)).toBe(canonical);
  });

  it.each(["mailto:robin@orbit.example", "javascript:alert(1)", "/u/robin", ""])(
    "returns null for %j",
    (url) => {
      expect(canonicalProfileUrl(url)).toBeNull();
    },
  );

  it("changes nothing when applied twice", () => {
    const host = fc.oneof(
      fc.constantFrom("twitter.com", "x.com", "m.reddit.com", "uk.linkedin.com", "constructor"),
      fc.domain(),
    );
    const memberPath = fc
      .tuple(fc.constantFrom("in", "IN", "company"), fc.constantFrom("ACoAA", "ACwAA", "acoaa"))
      .chain(([section, prefix]) => fc.webSegment().map((rest) => `/${section}/${prefix}${rest}`));
    const url = fc
      .record({
        host,
        path: fc.oneof(fc.webPath(), memberPath),
        port: fc.constantFrom("", ":80", ":443", ":8080"),
        protocol: fc.constantFrom("http", "https"),
        slashes: fc.constantFrom("", "/", "///"),
        www: fc.constantFrom("", "www.", "www.www."),
      })
      .map(
        ({ host: name, path, port, protocol, slashes, www }) =>
          `${protocol}://${www}${name}${port}${path}${slashes}?q=1#top`,
      );

    fc.assert(
      fc.property(url, (value) => {
        const once = canonicalProfileUrl(value);

        expect(once).not.toBeNull();
        expect(canonicalProfileUrl(String(once))).toBe(once);
      }),
    );
  });
});

describe("profileHash", () => {
  it("is the sha256 of the URL in hex", () => {
    expect(profileHash("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("personKey", () => {
  it.each([
    ["the canonical profile URL", {}, "https://x.com/robin_orbit"],
    ["the handle", { authorProfileUrl: null }, "x:robin_orbit"],
    ["the handle for an unusable URL", { authorProfileUrl: "robin" }, "x:robin_orbit"],
    ["the company", { authorProfileUrl: null, authorHandle: null }, "company:orbit.example"],
    [
      "the signal",
      { authorProfileUrl: null, authorHandle: null, companyDomain: null },
      "signal:signal-1",
    ],
  ])("is %s", (_case, data, key) => {
    expect(personKey({ ...signal, ...data })).toBe(key);
  });
});

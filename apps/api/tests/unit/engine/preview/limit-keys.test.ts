import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { emailKey, networkKey, websiteKey } from "../../../../src/engine/preview/limit-keys.js";

describe("emailKey", () => {
  it.each([
    "robin@studio.example",
    "Robin@Studio.Example",
    " robin+huglead@studio.example",
    "robin+a+b@studio.example",
  ])("counts %s as one person", (email) => {
    expect(emailKey(email)).toBe(emailKey("robin@studio.example"));
  });

  it("folds the dots of a Gmail address and its second domain, and of no other", () => {
    expect(emailKey("r.o.b.i.n+x@googlemail.com")).toBe(emailKey("robin@gmail.com"));
    expect(emailKey("r.obin@studio.example")).not.toBe(emailKey("robin@studio.example"));
  });

  it("keeps people and domains apart, and never holds the address", () => {
    expect(emailKey("robin@studio.example")).not.toBe(emailKey("alex@studio.example"));
    expect(emailKey("robin@studio.example")).not.toBe(emailKey("robin@other.example"));
    expect(emailKey("robin@studio.example")).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("websiteKey", () => {
  it.each([
    ["https://acme.example", "acme.example"],
    ["https://www.acme.example/pricing?ref=1", "acme.example"],
    ["http://ACME.example:8443", "acme.example"],
    ["https://acme.example./", "acme.example"],
    ["https://try.app.acme.example", "acme.example"],
    ["https://shop.acme.co.uk", "acme.co.uk"],
    ["https://acme.com.br", "acme.com.br"],
    ["https://acme.me.uk", "acme.me.uk"],
    ["https://acme.wordpress.com/about", "acme.wordpress.com"],
    ["https://acme.wixsite.com/site", "acme.wixsite.com"],
    ["https://one.vercel.app", "one.vercel.app"],
    ["https://preview.one.vercel.app", "one.vercel.app"],
    ["https://203.0.113.10/a", "203.0.113.10"],
    ["https://[2001:db8::1]/a", "[2001:db8::1]"],
  ])("counts %s as %s", (website, key) => {
    expect(websiteKey(website)).toBe(key);
  });
});

describe("websiteKey of a page on a store or a code host", () => {
  it.each([
    "https://apps.apple.com/app/acme",
    "https://play.google.com/store/apps/details",
    "https://www.github.com/acme/acme",
  ])("has none for %s", (website) => {
    expect(websiteKey(website)).toBeNull();
  });
});

describe("networkKey", () => {
  it.each([
    ["203.0.113.10", "203.0.113.10"],
    ["::ffff:203.0.113.10", "203.0.113.10"],
    ["unknown", "unknown"],
    ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2"],
    ["2001:0DB8:0001:0002::1", "2001:db8:1:2"],
    ["2001:db8::1", "2001:db8:0:0"],
    ["::1", "0:0:0:0"],
  ])("counts %s as %s", (ipAddress, key) => {
    expect(networkKey(ipAddress)).toBe(key);
  });

  it("is the same for every address of one IPv6 network", () => {
    const group = fc.integer({ min: 0, max: 0xffff }).map((value) => value.toString(16));

    fc.assert(
      fc.property(
        fc.array(group, { minLength: 4, maxLength: 4 }),
        fc.array(group, { minLength: 4, maxLength: 4 }),
        (network, host) => {
          expect(networkKey([...network, ...host].join(":"))).toBe(network.join(":"));
        },
      ),
    );
  });
});

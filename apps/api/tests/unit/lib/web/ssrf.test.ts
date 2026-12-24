import fc from "fast-check";
import type { LookupAddress } from "node:dns";
import { beforeEach, describe, expect, it, vi } from "vitest";

type MockLookup = (hostname: string, options: { all: true }) => Promise<LookupAddress[]>;

const { mockLookup } = vi.hoisted(() => ({ mockLookup: vi.fn<MockLookup>() }));

vi.mock("node:dns/promises", () => ({ lookup: mockLookup }));

const { assertPublicUrl, assertPublicUrlWithDns, isPrivateIpv4, isPrivateIpv6 } =
  await import("../../../../src/lib/web/ssrf.js");

beforeEach(() => {
  mockLookup.mockReset();
});

type Ipv6Block = readonly [prefix: readonly number[], bits: number];

const RESERVED_IPV4_BLOCKS = [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "224.0.0.0/4",
  "240.0.0.0/4",
] as const;

const RESERVED_IPV6_BLOCKS: readonly Ipv6Block[] = [
  [[0, 0, 0, 0, 0], 80],
  [[0x64, 0xff9b, 0, 0, 0, 0], 96],
  [[0xfc00], 7],
  [[0xfe80], 10],
];

const MAX_IPV4 = 2 ** 32 - 1;

function ipv4ToNumber(ip: string): number {
  return ip.split(".").reduce((value, octet) => value * 256 + Number(octet), 0);
}

function numberToIpv4(value: number): string {
  return [24, 16, 8, 0].map((shift) => Math.floor(value / 2 ** shift) % 256).join(".");
}

function ipv4BlockRange(block: string): readonly [number, number] {
  const [base = "", bits = ""] = block.split("/");
  const first = ipv4ToNumber(base);

  return [first, first + 2 ** (32 - Number(bits)) - 1];
}

function isReservedIpv4(ip: string): boolean {
  const value = ipv4ToNumber(ip);

  return RESERVED_IPV4_BLOCKS.some((block) => {
    const [first, last] = ipv4BlockRange(block);

    return value >= first && value <= last;
  });
}

function ipv6LastPrefixGroupRange([prefix, bits]: Ipv6Block): readonly [number, number] {
  const low = prefix.at(-1) ?? 0;

  return [low, low + 2 ** (prefix.length * 16 - bits) - 1];
}

function isReservedIpv6(groups: readonly number[]): boolean {
  return RESERVED_IPV6_BLOCKS.some((block) => {
    const [prefix] = block;
    const [low, high] = ipv6LastPrefixGroupRange(block);
    const last = groups[prefix.length - 1] ?? -1;

    return (
      prefix.slice(0, -1).every((group, index) => groups[index] === group) &&
      last >= low &&
      last <= high
    );
  });
}

function ipv6InBlock(block: Ipv6Block, lastPrefixGroup: number, rest: readonly number[]): number[] {
  return [...block[0].slice(0, -1), Math.min(0xffff, Math.max(0, lastPrefixGroup)), ...rest];
}

function joinCompressingLongestZeroRun(parts: readonly string[]): string {
  let run = { start: 0, length: 1 };

  parts.forEach((_, start) => {
    let length = 0;

    while (parts[start + length] === "0") {
      length += 1;
    }

    if (length > run.length) {
      run = { start, length };
    }
  });

  if (run.length < 2) {
    return parts.join(":");
  }

  return `${parts.slice(0, run.start).join(":")}::${parts.slice(run.start + run.length).join(":")}`;
}

function ipv6Spellings(groups: readonly number[]): string[] {
  const hex = groups.map((group) => group.toString(16));
  const tail = groups.slice(6).flatMap((group) => [Math.floor(group / 256), group % 256]);
  const withDottedTail = [...hex.slice(0, 6), tail.join(".")];

  return [hex, withDottedTail].flatMap((parts) => [
    parts.join(":"),
    joinCompressingLongestZeroRun(parts),
  ]);
}

const octet = fc.integer({ min: 0, max: 255 });

const ipv4Address = fc.oneof(
  fc.tuple(octet, octet, octet, octet).map((octets) => octets.join(".")),
  fc.constantFrom(...RESERVED_IPV4_BLOCKS).chain((block) => {
    const [first, last] = ipv4BlockRange(block);

    return fc
      .integer({ min: -256, max: last - first + 256 })
      .map((offset) => numberToIpv4(Math.min(MAX_IPV4, Math.max(0, first + offset))));
  }),
);

const IPV4_BLOCK_EDGES = RESERVED_IPV4_BLOCKS.flatMap((block) => {
  const [first, last] = ipv4BlockRange(block);

  return [first - 1, first, last, last + 1];
})
  .filter((value) => value >= 0 && value <= MAX_IPV4)
  .map((value): [string] => [numberToIpv4(value)]);

const hextet = fc.oneof(fc.integer({ min: 0, max: 0xffff }), fc.constant(0));

const ipv6Groups = fc.oneof(
  fc.array(hextet, { minLength: 8, maxLength: 8 }),
  fc.constantFrom(...RESERVED_IPV6_BLOCKS).chain((block) => {
    const [low, high] = ipv6LastPrefixGroupRange(block);
    const restLength = 8 - block[0].length;

    return fc
      .tuple(
        fc.oneof(
          fc.constantFrom(low - 1, low, high, high + 1),
          fc.integer({ min: low, max: high }),
        ),
        fc.array(hextet, { minLength: restLength, maxLength: restLength }),
      )
      .map(([lastPrefixGroup, rest]) => ipv6InBlock(block, lastPrefixGroup, rest));
  }),
);

const IPV6_BLOCK_EDGES = RESERVED_IPV6_BLOCKS.flatMap((block) => {
  const [low, high] = ipv6LastPrefixGroupRange(block);
  const rest = Array.from({ length: 8 - block[0].length }, () => 1);

  return [low - 1, low, high, high + 1].map((edge): [number[]] => [ipv6InBlock(block, edge, rest)]);
});

describe("assertPublicUrl", () => {
  it("rejects an unparseable URL", () => {
    const result = assertPublicUrl("not a url");

    expect(result).toEqual({ ok: false, reason: "the URL is not parseable" });
  });

  it.each([["ftp://example.com"], ["file:///etc/passwd"], ["data:text/plain,hi"]])(
    "rejects the non-http(s) scheme in %s",
    (raw) => {
      const result = assertPublicUrl(raw);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.reason).toContain("is not allowed");
      }
    },
  );

  it("names the rejected scheme in the reason", () => {
    const result = assertPublicUrl("ftp://example.com");

    expect(result).toEqual({ ok: false, reason: 'scheme "ftp" is not allowed' });
  });

  it.each([
    ["https://admin:hunter2@cdn.example.com/clip.mp3", "user and password"],
    ["https://admin@cdn.example.com/clip.mp3", "user only"],
    ["https://:hunter2@cdn.example.com/clip.mp3", "password only"],
  ])("rejects the credentialed URL %s (%s)", (raw) => {
    const result = assertPublicUrl(raw);

    expect(result).toEqual({ ok: false, reason: "the URL must not carry embedded credentials" });
  });

  it("accepts a public https URL and preserves it", () => {
    const result = assertPublicUrl("https://example.com/path?q=1");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.url.protocol).toBe("https:");
      expect(result.url.hostname).toBe("example.com");
    }
  });

  it("upgrades an http URL to https", () => {
    const result = assertPublicUrl("http://example.com/page");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.url.protocol).toBe("https:");
      expect(result.url.toString()).toBe("https://example.com/page");
    }
  });

  it("normalizes non-canonical private IPv4 forms before classifying them", () => {
    expect(assertPublicUrl("https://0177.0.0.1/").ok).toBe(false);
    expect(assertPublicUrl("https://127.1/").ok).toBe(false);
  });

  it("rejects localhost by name", () => {
    const result = assertPublicUrl("https://localhost/");

    expect(result).toEqual({ ok: false, reason: "host localhost is not allowed" });
  });

  it("rejects the GCP metadata hostname", () => {
    const result = assertPublicUrl("https://metadata.google.internal/computeMetadata/");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toContain("metadata.google.internal");
    }
  });

  it.each([["https://service.internal/"], ["https://printer.local/"]])(
    "rejects the private-network suffix in %s",
    (raw) => {
      const result = assertPublicUrl(raw);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.reason).toContain("resolves to a private network");
      }
    },
  );

  it.each([
    ["https://localhost./"],
    ["https://LOCALHOST../"],
    ["https://metadata.google.internal./"],
    ["https://service.internal./"],
    ["https://printer.local./"],
    ["https://10.0.0.8../"],
  ])("rejects %s, a blocked host written with trailing dots", (raw) => {
    expect(assertPublicUrl(raw).ok).toBe(false);
  });

  it("gives a public host without its trailing dot", () => {
    const result = assertPublicUrl("https://example.com.:8443/page");

    expect(result).toMatchObject({ ok: true, url: { href: "https://example.com:8443/page" } });
  });

  it("matches blocked hostnames case-insensitively", () => {
    const result = assertPublicUrl("https://LOCALHOST/");

    expect(result.ok).toBe(false);
  });

  it("accepts a normal public hostname that merely contains a blocked substring", () => {
    const result = assertPublicUrl("https://internal-tools.example.com/");

    expect(result.ok).toBe(true);
  });
});

describe("isPrivateIpv4 defensive guard", () => {
  it.each([
    ["1.2.3", "too few octets"],
    ["1.2.3.4.5", "too many octets"],
    ["1.2.3.999", "octet out of range"],
    ["1.2.3.-1", "negative octet"],
    ["1.2.3.x", "non-numeric octet"],
  ])("rejects the malformed address %s (%s)", (ip) => {
    expect(isPrivateIpv4(ip)).toBe(true);
  });
});

describe("reserved IPv4 blocks", () => {
  it("treats an IPv4 address as private exactly when a reserved block holds it, bare and as a URL host", () => {
    fc.assert(
      fc.property(ipv4Address, (ip) => {
        const reserved = isReservedIpv4(ip);

        expect(isPrivateIpv4(ip)).toBe(reserved);
        expect(assertPublicUrl(`https://${ip}/`)).toEqual(
          reserved
            ? { ok: false, reason: `host ${ip} is a private/reserved address` }
            : { ok: true, url: expect.any(URL) },
        );
      }),
      { examples: IPV4_BLOCK_EDGES },
    );
  });
});

describe("reserved IPv6 blocks", () => {
  it("treats an IPv6 address as private exactly when a reserved block holds it, however it is spelled, bare and as a URL host", () => {
    fc.assert(
      fc.property(ipv6Groups, (groups) => {
        const reserved = isReservedIpv6(groups);

        for (const spelling of ipv6Spellings(groups)) {
          expect(isPrivateIpv6(spelling)).toBe(reserved);
          expect(assertPublicUrl(`https://[${spelling}]/`).ok).toBe(!reserved);
        }
      }),
      { examples: IPV6_BLOCK_EDGES },
    );
  });
});

describe("isPrivateIpv6", () => {
  it.each([
    ["not:an:address", "non-hex groups"],
    ["1:2:3", "too few groups"],
    ["1:2:3:4:5:6:7:8:9", "too many groups"],
    ["1::2::3", "more than one compression marker"],
    ["1:2:3:4::5:6:7:8", "compression marker standing for no groups"],
    ["::ffff:999.0.0.1", "embedded IPv4 octet out of range"],
    ["12345::1", "hextet longer than four digits"],
  ])("fails closed on the unparseable address %s (%s)", (ip) => {
    expect(isPrivateIpv6(ip)).toBe(true);
  });
});

describe("assertPublicUrlWithDns", () => {
  it("rejects a hostname whose resolved address is private", async () => {
    mockLookup.mockResolvedValueOnce([{ address: "169.254.169.254", family: 4 }]);

    const result = await assertPublicUrlWithDns("https://rebind.example.com/avatar.png");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toContain("169.254.169.254");
    }
  });

  it("rejects a hostname that resolves to an expanded IPv4-mapped loopback address", async () => {
    mockLookup.mockResolvedValueOnce([{ address: "0:0:0:0:0:ffff:7f00:1", family: 6 }]);

    const result = await assertPublicUrlWithDns("https://rebind.example.com/avatar.png");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toContain("0:0:0:0:0:ffff:7f00:1");
    }
  });

  it("rejects a hostname when only one of several resolved addresses is private", async () => {
    mockLookup.mockResolvedValueOnce([
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.7", family: 4 },
    ]);

    const result = await assertPublicUrlWithDns("https://mixed.example.com/avatar.png");

    expect(result.ok).toBe(false);
  });

  it("accepts a hostname that resolves only to public addresses", async () => {
    mockLookup.mockResolvedValueOnce([{ address: "93.184.216.34", family: 4 }]);

    const result = await assertPublicUrlWithDns("https://cdn.example.com/avatar.png");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.addresses).toEqual([{ address: "93.184.216.34", family: 4 }]);
    }
  });

  it("rejects a hostname that cannot be resolved as unresolved, not as blocked", async () => {
    mockLookup.mockRejectedValueOnce(new Error("ENOTFOUND"));

    const result = await assertPublicUrlWithDns("https://missing.example.com/avatar.png");

    expect(result).toEqual({
      ok: false,
      kind: "unresolved",
      reason: "host missing.example.com could not be resolved",
    });
  });

  it("reports an empty DNS answer as unresolved", async () => {
    mockLookup.mockResolvedValueOnce([]);

    const result = await assertPublicUrlWithDns("https://empty.example.com/avatar.png");

    expect(result).toEqual({
      ok: false,
      kind: "unresolved",
      reason: "host empty.example.com could not be resolved",
    });
  });

  it("reports a URL the guard refuses as blocked", async () => {
    const result = await assertPublicUrlWithDns("https://localhost/avatar.png");

    expect(result).toEqual({
      ok: false,
      kind: "blocked",
      reason: "host localhost is not allowed",
    });
  });

  it("skips resolution for an address literal", async () => {
    const result = await assertPublicUrlWithDns("https://93.184.216.34/avatar.png");

    expect(result.ok).toBe(true);
    expect(mockLookup).not.toHaveBeenCalled();
  });
});

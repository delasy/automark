import fc from "fast-check";
import { BlockList } from "node:net";
import { describe, expect, it } from "vitest";
import { isPrivateIpv4, isPrivateIpv6 } from "../../../../src/lib/web/ssrf.js";

const RESERVED_IPV4_CIDRS = [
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

const RESERVED_IPV6_CIDRS = ["::/80", "64:ff9b::/96", "fc00::/7", "fe80::/10"] as const;

const IPV4_BITS = 32;
const IPV6_GROUPS = 8;
const NUM_RUNS = 2000;

function blockListOf(cidrs: readonly string[], family: "ipv4" | "ipv6"): BlockList {
  const list = new BlockList();

  for (const cidr of cidrs) {
    const [network = "", prefix = ""] = cidr.split("/");
    list.addSubnet(network, Number(prefix), family);
  }

  return list;
}

const reservedIpv4 = blockListOf(RESERVED_IPV4_CIDRS, "ipv4");
const reservedIpv6 = blockListOf(RESERVED_IPV6_CIDRS, "ipv6");

function ipv4FromNumber(value: number): string {
  return [24, 16, 8, 0].map((shift) => Math.floor(value / 2 ** shift) % 256).join(".");
}

function ipv4Number(address: string): number {
  return address.split(".").reduce((value, octet) => value * 256 + Number(octet), 0);
}

const ipv4EdgeNumbers = fc.constantFrom(...RESERVED_IPV4_CIDRS).chain((cidr) => {
  const [network = "", prefix = ""] = cidr.split("/");
  const first = ipv4Number(network);
  const last = first + 2 ** (IPV4_BITS - Number(prefix)) - 1;

  return fc.constantFrom(first - 1, first, first + 1, last - 1, last, last + 1);
});

const ipv4Address = fc
  .oneof(fc.integer({ min: 0, max: 2 ** IPV4_BITS - 1 }), ipv4EdgeNumbers)
  .filter((value) => value >= 0 && value < 2 ** IPV4_BITS)
  .map(ipv4FromNumber);

const hextet = fc.oneof(
  fc.integer({ min: 0, max: 0xffff }),
  fc.constantFrom(0, 0x64, 0xff9b, 0xffff, 0xfbff, 0xfc00, 0xfdff, 0xfe00, 0xfe7f, 0xfe80, 0xfebf),
);

const ipv6Groups = fc.oneof(
  fc.array(hextet, { minLength: IPV6_GROUPS, maxLength: IPV6_GROUPS }),
  fc
    .tuple(fc.integer({ min: 0, max: IPV6_GROUPS }), fc.array(hextet, { minLength: IPV6_GROUPS }))
    .map(([zeros, tail]) =>
      [...Array.from({ length: zeros }, () => 0), ...tail].slice(0, IPV6_GROUPS),
    ),
);

function fullIpv6(groups: readonly number[]): string {
  return groups.map((group) => group.toString(16)).join(":");
}

function urlIpv6(groups: readonly number[]): string {
  return new URL(`http://[${fullIpv6(groups)}]/`).hostname.slice(1, -1);
}

describe("isPrivateIpv4 against node's BlockList", () => {
  it("blocks exactly the addresses a CIDR list of the reserved IPv4 blocks holds", () => {
    fc.assert(
      fc.property(ipv4Address, (address) => {
        expect(isPrivateIpv4(address), address).toBe(reservedIpv4.check(address, "ipv4"));
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe("isPrivateIpv6 against node's BlockList", () => {
  it("blocks exactly the addresses a CIDR list of the reserved IPv6 blocks holds, in either spelling", () => {
    fc.assert(
      fc.property(ipv6Groups, (groups) => {
        const expected = reservedIpv6.check(fullIpv6(groups), "ipv6");

        expect(isPrivateIpv6(fullIpv6(groups)), fullIpv6(groups)).toBe(expected);
        expect(isPrivateIpv6(urlIpv6(groups)), urlIpv6(groups)).toBe(expected);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

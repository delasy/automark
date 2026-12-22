import { AUTOMARK_LINK_DOMAIN, partnerLinkDomains } from "../constants/link-rel.constant.js";

const PARTNER_REL = "noopener";
const EXTERNAL_REL = "nofollow noopener noreferrer";
const HTTP_PROTOCOLS: ReadonlySet<string> = new Set(["http:", "https:"]);

const SCHEME_PATTERN = /^([a-z][a-z0-9+.-]*):/i;

const PROBE_BASES = ["https://a.relative.invalid/", "https://b.relative.invalid/"] as const;

function parseUrl(href: string, base?: string): URL | null {
  return URL.canParse(href, base) ? new URL(href, base) : null;
}

function isOnDomain(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

function hasNonHttpScheme(href: string): boolean {
  const scheme = SCHEME_PATTERN.exec(href.trim())?.[1];
  return scheme !== undefined && !HTTP_PROTOCOLS.has(`${scheme.toLowerCase()}:`);
}

export function resolveLinkRel(href: string, firstPartyRel?: string): string | undefined {
  if (hasNonHttpScheme(href)) {
    return undefined;
  }
  const [firstBase, secondBase] = PROBE_BASES;
  const resolved = parseUrl(href, firstBase);
  const probe = parseUrl(href, secondBase);
  if (!resolved || !probe) {
    return EXTERNAL_REL;
  }
  if (!HTTP_PROTOCOLS.has(resolved.protocol)) {
    return undefined;
  }
  if (resolved.hostname !== probe.hostname) {
    return undefined;
  }

  const hostname = resolved.hostname.toLowerCase();
  if (isOnDomain(hostname, AUTOMARK_LINK_DOMAIN)) {
    return firstPartyRel;
  }
  if (partnerLinkDomains.some((domain) => isOnDomain(hostname, domain))) {
    return PARTNER_REL;
  }
  return EXTERNAL_REL;
}

import { isIPv4 } from "node:net";
import { urlOf } from "./fetch-routes.js";

const NETWORK_PROTOCOLS: ReadonlySet<string> = new Set(["http:", "https:", "ws:", "wss:"]);

const refusedRequests: string[] = [];

function isLoopbackIpv4(hostname: string): boolean {
  return hostname.startsWith("127.") && isIPv4(hostname);
}

function isLoopback(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    isLoopbackIpv4(hostname) ||
    hostname === "[::1]"
  );
}

export function installOutboundGuard(): void {
  const passthrough = globalThis.fetch;

  globalThis.fetch = async (input, init) => {
    const url = URL.parse(urlOf(input));

    if (url !== null && NETWORK_PROTOCOLS.has(url.protocol) && !isLoopback(url.hostname)) {
      refusedRequests.push(url.href);
      throw new Error(`Tests reach only loopback servers and emulators; refused ${url.href}`);
    }

    return passthrough(input, init);
  };
}

export function takeRefusedRequests(): string[] {
  return refusedRequests.splice(0);
}

export function failOnRefusedRequests(): void {
  const refused = takeRefusedRequests();

  if (refused.length > 0) {
    throw new Error(`Requests to hosts off loopback: ${refused.join(", ")}`);
  }
}

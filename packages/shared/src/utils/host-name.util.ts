export function hostWithoutWww({ hostname }: Pick<URL, "hostname">): string {
  return hostname.replace(/^(?:www\.)+(?=[^.]+\.)/, "");
}

export function isOnDomain(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

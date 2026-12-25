export function hostWithoutWww({ hostname }: Pick<URL, "hostname">): string {
  return hostname.replace(/^(?:www\.)+(?=[^.]+\.)/, "");
}

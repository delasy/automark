export function parseWebUrl(value: string): URL | null {
  const url = URL.parse(value);
  return url?.protocol === "https:" || url?.protocol === "http:" ? url : null;
}

export function hostWithoutWww({ hostname }: URL): string {
  return hostname.replace(/^(?:www\.)+(?=[^.]+\.)/, "");
}

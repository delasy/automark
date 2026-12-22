export function makeCorsOriginCheck(origins: string[]): (origin: string) => string | null {
  const allowed = new Set(origins.filter((o) => o !== "*"));

  return (origin) => (allowed.has(origin) ? origin : null);
}

export function hasPathPrefix(pathname: string, prefixes: ReadonlyArray<string>): boolean {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

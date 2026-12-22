export function currentPagePath(): string {
  return `${window.location.pathname}${window.location.search}`;
}

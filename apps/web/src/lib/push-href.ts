export function pushHref(href: string): void {
  const { pathname, search } = window.location;

  if (`${pathname}${search}` !== href) {
    window.history.pushState(null, "", href);
  }
}

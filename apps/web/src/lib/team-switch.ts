import { routes } from "@automark/shared/constants";

export function teamSwitchHref(pathname: string, activeSlug: string, nextSlug: string): string {
  const segments = pathname.split("/").filter((segment) => segment.length > 0);

  if (segments[0] !== activeSlug) {
    return routes.teamHome(nextSlug);
  }

  return routes.teamPath(nextSlug, segments.slice(1));
}

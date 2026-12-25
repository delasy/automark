import { routes } from "@huglead/shared/constants";

export function organizationSwitchHref(
  pathname: string,
  activeSlug: string,
  nextSlug: string,
): string {
  const segments = pathname.split("/").filter((segment) => segment.length > 0);

  if (segments[0] !== activeSlug) {
    return routes.organizationHome(nextSlug);
  }

  return routes.organizationPath(nextSlug, segments.slice(1));
}

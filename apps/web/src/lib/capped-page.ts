import { routes } from "@huglead/shared/constants";
import { hasPathPrefix } from "./path-prefix";

export function isCappedPage(pathname: string): boolean {
  const [, organizationSlug = ""] = pathname.split("/");

  return hasPathPrefix(pathname, [
    routes.account,
    routes.organizationConnect(organizationSlug),
    routes.organizationSettings(organizationSlug),
  ]);
}

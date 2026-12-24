import { routes } from "@huglead/shared/constants";
import { hasPathPrefix } from "./path-prefix";

export function isCappedPage(pathname: string): boolean {
  const [, teamSlug = ""] = pathname.split("/");

  return hasPathPrefix(pathname, [
    routes.account,
    routes.teamConnect(teamSlug),
    routes.teamSettings(teamSlug),
  ]);
}

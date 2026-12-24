import { routes } from "@huglead/shared/constants";
import { hasPathPrefix } from "./path-prefix";

/** Whether the page at `pathname` renders a capped `AppPage`, for the skeleton drawn before it. */
export function isCappedPage(pathname: string): boolean {
  const [, teamSlug = ""] = pathname.split("/");

  return hasPathPrefix(pathname, [routes.account, routes.teamSettings(teamSlug)]);
}

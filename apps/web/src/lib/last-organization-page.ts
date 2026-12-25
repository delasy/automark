import { routes } from "@huglead/shared/constants";
import type { OrganizationDto } from "@huglead/shared/dtos";
import { hasPathPrefix } from "./path-prefix";
import { isSettingsPath } from "./settings-sections";
import { safeSessionGetItem, safeSessionSetItem } from "./storage";
import { lastOrganizationPageKey } from "./storage-keys";

type RememberedOrganization = Pick<OrganizationDto, "id" | "slug">;

export function rememberOrganizationPage(
  { id, slug }: RememberedOrganization,
  pathname: string,
  search: string,
): void {
  const home = routes.organizationHome(slug);

  if (!hasPathPrefix(pathname, [home]) || isSettingsPath(pathname, slug)) {
    return;
  }

  const page = pathname.slice(home.length);

  safeSessionSetItem(lastOrganizationPageKey(id), search === "" ? page : `${page}?${search}`);
}

export function lastOrganizationPageHref({ id, slug }: RememberedOrganization): string {
  return `${routes.organizationHome(slug)}${safeSessionGetItem(lastOrganizationPageKey(id)) ?? ""}`;
}

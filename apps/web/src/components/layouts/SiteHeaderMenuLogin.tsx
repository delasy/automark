import { routes } from "@huglead/shared/constants";
import { MenuItem } from "@huglead/ui";
import { LOGIN_CTA_LABEL } from "../../content/marketing-copy";

export function SiteHeaderMenuLogin() {
  return (
    <>
      <span aria-hidden="true" className="my-1 h-px shrink-0 bg-border" />
      <MenuItem href={routes.login}>{LOGIN_CTA_LABEL}</MenuItem>
    </>
  );
}

import { routes } from "@huglead/shared/constants";

export function opensWithoutPlan(pathname: string, organizationSlug: string): boolean {
  return pathname === routes.organizationConnect(organizationSlug);
}

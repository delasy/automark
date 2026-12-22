import { routes } from "@automark/shared/constants";
import {
  Cog6ToothIcon,
  CreditCardIcon,
  HomeIcon,
  UserCircleIcon,
  UsersIcon,
} from "@heroicons/react/24/outline";
import type { ComponentType } from "react";
import { hasPathPrefix } from "../../lib/path-prefix";

export type SidebarView = "main" | "team" | "account";

export type SidebarNavMatch = "exact" | "prefix";

export interface SidebarNavEntry {
  href: (teamSlug: string) => string;
  icon: ComponentType<{ className?: string }>;
  label: string;
  managerOnly?: boolean;
  match: SidebarNavMatch;
}

export const MAIN_NAV_ENTRIES: readonly SidebarNavEntry[] = [
  { href: routes.teamHome, icon: HomeIcon, label: "Home", match: "exact" },
];

export const TEAM_SETTINGS_NAV_ENTRIES: readonly SidebarNavEntry[] = [
  { href: routes.teamSettings, icon: Cog6ToothIcon, label: "General", match: "exact" },
  {
    href: routes.teamBilling,
    icon: CreditCardIcon,
    label: "Billing",
    managerOnly: true,
    match: "prefix",
  },
  { href: routes.teamMembers, icon: UsersIcon, label: "Members", match: "prefix" },
];

export const ACCOUNT_SETTINGS_NAV_ENTRIES: readonly SidebarNavEntry[] = [
  { href: () => routes.account, icon: UserCircleIcon, label: "Account", match: "prefix" },
];

function entryPaths(entries: readonly SidebarNavEntry[], teamSlug: string): string[] {
  return entries.map((entry) => entry.href(teamSlug));
}

export function sidebarViewFor(pathname: string, teamSlug: string): SidebarView {
  if (hasPathPrefix(pathname, entryPaths(ACCOUNT_SETTINGS_NAV_ENTRIES, teamSlug))) {
    return "account";
  }

  return hasPathPrefix(pathname, entryPaths(TEAM_SETTINGS_NAV_ENTRIES, teamSlug)) ? "team" : "main";
}

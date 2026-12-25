import { routes } from "@huglead/shared/constants";
import type { OrganizationDto } from "@huglead/shared/dtos";
import { canManageOrganization } from "./organization-permissions";
import { hasPathPrefix } from "./path-prefix";

type SettingsViewer = Pick<OrganizationDto, "accessState" | "onboardingRequired" | "viewerRole">;

export type SettingsSectionId = "billing" | "general" | "members";

export interface SettingsSection {
  canOpen: (viewer: SettingsViewer) => boolean;
  href: (organizationSlug: string) => string;
  id: SettingsSectionId;
  label: string;
}

export interface SettingsGroup {
  label: string;
  sections: ReadonlyArray<SettingsSection>;
}

export function canOpenGeneral({ accessState, viewerRole }: SettingsViewer): boolean {
  return viewerRole === "owner" || accessState === "normal";
}

function canOpenMembers(viewer: SettingsViewer): boolean {
  return !viewer.onboardingRequired && canOpenGeneral(viewer);
}

function canOpenBilling({ accessState, viewerRole }: SettingsViewer): boolean {
  return viewerRole === "owner" || (accessState === "normal" && canManageOrganization(viewerRole));
}

const settingsGroups: ReadonlyArray<SettingsGroup> = [
  {
    label: "Organization",
    sections: [
      {
        canOpen: canOpenGeneral,
        href: routes.organizationSettings,
        id: "general",
        label: "General",
      },
      {
        canOpen: canOpenMembers,
        href: routes.organizationMembers,
        id: "members",
        label: "Members",
      },
      {
        canOpen: canOpenBilling,
        href: routes.organizationBilling,
        id: "billing",
        label: "Billing",
      },
    ],
  },
  { label: "Finding leads", sections: [] },
];

export function openSettingsGroups(viewer: SettingsViewer): SettingsGroup[] {
  return settingsGroups
    .map(({ label, sections }) => ({
      label,
      sections: sections.filter(({ canOpen }) => canOpen(viewer)),
    }))
    .filter(({ sections }) => sections.length > 0);
}

export function isSettingsPath(pathname: string, organizationSlug: string): boolean {
  return hasPathPrefix(pathname, [routes.organizationSettings(organizationSlug)]);
}

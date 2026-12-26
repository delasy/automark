import { routes } from "@huglead/shared/constants";
import type { OrganizationDto } from "@huglead/shared/dtos";
import { canManageOrganization } from "./organization-permissions";
import { hasPathPrefix } from "./path-prefix";

type SettingsViewer = Pick<OrganizationDto, "accessState" | "onboardingRequired" | "viewerRole">;

export type SettingsSectionId =
  | "accounts"
  | "billing"
  | "competitors"
  | "goals"
  | "members"
  | "messages"
  | "organization"
  | "profile"
  | "signals"
  | "targeting";

export interface SettingsSection {
  canOpen: (viewer: SettingsViewer) => boolean;
  href: (organizationSlug: string) => string;
  id: SettingsSectionId;
  label: string;
}

export interface SettingsGroup {
  label: string | null;
  sections: ReadonlyArray<SettingsSection>;
}

export function canOpenSettings({ accessState, viewerRole }: SettingsViewer): boolean {
  return viewerRole === "owner" || accessState === "normal";
}

function canOpenAfterOnboarding(viewer: SettingsViewer): boolean {
  return !viewer.onboardingRequired && canOpenSettings(viewer);
}

function canOpenBilling(viewer: SettingsViewer): boolean {
  return canOpenAfterOnboarding(viewer) && canManageOrganization(viewer.viewerRole);
}

const settingsGroups: ReadonlyArray<SettingsGroup> = [
  {
    label: null,
    sections: [
      {
        canOpen: canOpenSettings,
        href: routes.organizationSettings,
        id: "organization",
        label: "Organization settings",
      },
      {
        canOpen: canOpenAfterOnboarding,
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
  {
    label: "Finding leads",
    sections: [
      {
        canOpen: canOpenAfterOnboarding,
        href: routes.organizationProfile,
        id: "profile",
        label: "Company profile",
      },
      {
        canOpen: canOpenAfterOnboarding,
        href: routes.organizationAccounts,
        id: "accounts",
        label: "Social accounts",
      },
      {
        canOpen: canOpenAfterOnboarding,
        href: routes.organizationGoals,
        id: "goals",
        label: "Goals",
      },
      {
        canOpen: canOpenAfterOnboarding,
        href: routes.organizationMessages,
        id: "messages",
        label: "Messages",
      },
      {
        canOpen: canOpenAfterOnboarding,
        href: routes.organizationTargeting,
        id: "targeting",
        label: "Targeting",
      },
      {
        canOpen: canOpenAfterOnboarding,
        href: routes.organizationSignals,
        id: "signals",
        label: "Signals and keywords",
      },
      {
        canOpen: canOpenAfterOnboarding,
        href: routes.organizationCompetitors,
        id: "competitors",
        label: "Competitors",
      },
    ],
  },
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

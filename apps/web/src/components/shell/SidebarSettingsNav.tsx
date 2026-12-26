"use client";

import {
  ArrowLeftIcon,
  AtSymbolIcon,
  BoltIcon,
  BuildingOffice2Icon,
  ChatBubbleLeftRightIcon,
  Cog6ToothIcon,
  CreditCardIcon,
  FlagIcon,
  FunnelIcon,
  ScaleIcon,
  UsersIcon,
} from "@heroicons/react/24/outline";
import type { OrganizationDto } from "@huglead/shared/dtos";
import { Text } from "@huglead/ui";
import { usePathname } from "next/navigation";
import { useId, useMemo, type ReactNode } from "react";
import { lastOrganizationPageHref } from "../../lib/last-organization-page";
import { openSettingsGroups, type SettingsSectionId } from "../../lib/settings-sections";
import { SidebarNavItem } from "./SidebarNavItem";

interface SidebarSettingsNavProps {
  activeOrganization: OrganizationDto;
  onNavigate: () => void;
}

interface SidebarSettingsGroupProps {
  children: ReactNode;
  label: string | null;
}

const BACK_ICON = <ArrowLeftIcon className="size-4.5 shrink-0" />;

const SECTION_ICONS: Readonly<Record<SettingsSectionId, ReactNode>> = {
  accounts: <AtSymbolIcon className="size-4.5 shrink-0" />,
  billing: <CreditCardIcon className="size-4.5 shrink-0" />,
  competitors: <ScaleIcon className="size-4.5 shrink-0" />,
  goals: <FlagIcon className="size-4.5 shrink-0" />,
  members: <UsersIcon className="size-4.5 shrink-0" />,
  messages: <ChatBubbleLeftRightIcon className="size-4.5 shrink-0" />,
  organization: <Cog6ToothIcon className="size-4.5 shrink-0" />,
  profile: <BuildingOffice2Icon className="size-4.5 shrink-0" />,
  signals: <BoltIcon className="size-4.5 shrink-0" />,
  targeting: <FunnelIcon className="size-4.5 shrink-0" />,
};

function SidebarSettingsGroup({ children, label }: Readonly<SidebarSettingsGroupProps>) {
  const labelId = useId();

  if (label === null) {
    return <div className="flex flex-col gap-0.5">{children}</div>;
  }

  return (
    <div aria-labelledby={labelId} className="flex flex-col gap-0.5" role="group">
      <Text
        as="span"
        className="px-2.5 pb-1 text-dense/4.75 font-medium text-sidebar-muted"
        id={labelId}
      >
        {label}
      </Text>
      {children}
    </div>
  );
}

export function SidebarSettingsNav({
  activeOrganization,
  onNavigate,
}: Readonly<SidebarSettingsNavProps>) {
  const pathname = usePathname();
  const { id, slug } = activeOrganization;
  const backHref = useMemo(() => lastOrganizationPageHref({ id, slug }), [id, slug]);

  return (
    <nav aria-label="Settings" className="flex flex-col gap-3.5">
      <SidebarNavItem href={backHref} icon={BACK_ICON} label="Back" onClick={onNavigate} />

      {openSettingsGroups(activeOrganization).map((group) => (
        <SidebarSettingsGroup key={group.label} label={group.label}>
          {group.sections.map((section) => {
            const href = section.href(slug);

            return (
              <SidebarNavItem
                href={href}
                icon={SECTION_ICONS[section.id]}
                key={section.id}
                label={section.label}
                onClick={onNavigate}
                tone={pathname === href ? "active" : "default"}
              />
            );
          })}
        </SidebarSettingsGroup>
      ))}
    </nav>
  );
}

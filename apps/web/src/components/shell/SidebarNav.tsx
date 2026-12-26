"use client";

import { Cog6ToothIcon, InboxIcon, LinkIcon } from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import type { OrganizationDto } from "@huglead/shared/dtos";
import { usePathname } from "next/navigation";
import { canOpenSettings } from "../../lib/settings-sections";
import { SidebarNavItem } from "./SidebarNavItem";

interface SidebarNavProps {
  activeOrganization: OrganizationDto;
  onNavigate: () => void;
}

const LEADS_ICON = <InboxIcon className="size-4.5 shrink-0" />;
const CONNECT_ICON = <LinkIcon className="size-4.5 shrink-0" />;
const SETTINGS_ICON = <Cog6ToothIcon className="size-4.5 shrink-0" />;

function canOpenLeads({ accessState, viewerRole }: OrganizationDto): boolean {
  return viewerRole === "owner" || accessState === "normal";
}

export function SidebarNav({ activeOrganization, onNavigate }: Readonly<SidebarNavProps>) {
  const pathname = usePathname();
  const leadsHref = routes.organizationHome(activeOrganization.slug);
  const connectHref = routes.organizationConnect(activeOrganization.slug);

  return (
    <nav aria-label="Sidebar" className="flex flex-col gap-0.5">
      {canOpenLeads(activeOrganization) ? (
        <SidebarNavItem
          href={leadsHref}
          icon={LEADS_ICON}
          label="Leads"
          onClick={onNavigate}
          tone={pathname === leadsHref ? "active" : "default"}
        />
      ) : null}
      <SidebarNavItem
        href={connectHref}
        icon={CONNECT_ICON}
        label="Connect"
        onClick={onNavigate}
        tone={pathname === connectHref ? "active" : "default"}
      />
      {canOpenSettings(activeOrganization) ? (
        <SidebarNavItem
          href={routes.organizationSettings(activeOrganization.slug)}
          icon={SETTINGS_ICON}
          label="Settings"
          onClick={onNavigate}
        />
      ) : null}
    </nav>
  );
}

"use client";

import { CreditCardIcon, InboxIcon, LinkIcon, UsersIcon } from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import type { OrganizationDto } from "@huglead/shared/dtos";
import { usePathname } from "next/navigation";
import { canManageOrganization } from "../organizations/members/organization-permissions";
import { SidebarNavItem } from "./SidebarNavItem";

interface SidebarNavProps {
  activeOrganization: OrganizationDto;
  onNavigate: () => void;
}

const LEADS_ICON = <InboxIcon className="size-4.5 shrink-0" />;
const CONNECT_ICON = <LinkIcon className="size-4.5 shrink-0" />;
const MEMBERS_ICON = <UsersIcon className="size-4.5 shrink-0" />;
const BILLING_ICON = <CreditCardIcon className="size-4.5 shrink-0" />;

function canOpenLeads({ accessState, viewerRole }: OrganizationDto): boolean {
  return viewerRole === "owner" || accessState === "normal";
}

function canOpenBilling({ accessState, viewerRole }: OrganizationDto): boolean {
  return viewerRole === "owner" || (accessState === "normal" && canManageOrganization(viewerRole));
}

function canOpenMembers({ accessState, onboardingRequired, viewerRole }: OrganizationDto): boolean {
  return !onboardingRequired && (viewerRole === "owner" || accessState === "normal");
}

export function SidebarNav({ activeOrganization, onNavigate }: Readonly<SidebarNavProps>) {
  const pathname = usePathname();
  const leadsHref = routes.organizationHome(activeOrganization.slug);
  const connectHref = routes.organizationConnect(activeOrganization.slug);
  const membersHref = routes.organizationMembers(activeOrganization.slug);
  const billingHref = routes.organizationBilling(activeOrganization.slug);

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
      {canOpenMembers(activeOrganization) ? (
        <SidebarNavItem
          href={membersHref}
          icon={MEMBERS_ICON}
          label="Members"
          onClick={onNavigate}
          tone={pathname === membersHref ? "active" : "default"}
        />
      ) : null}
      {canOpenBilling(activeOrganization) ? (
        <SidebarNavItem
          href={billingHref}
          icon={BILLING_ICON}
          label="Billing"
          onClick={onNavigate}
          tone={pathname === billingHref ? "active" : "default"}
        />
      ) : null}
    </nav>
  );
}

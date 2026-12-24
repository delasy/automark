"use client";

import { CreditCardIcon, LinkIcon } from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import type { TeamDto } from "@huglead/shared/dtos";
import { usePathname } from "next/navigation";
import { canManageTeam } from "../teams/members/team-permissions";
import { SidebarNavItem } from "./SidebarNavItem";

interface SidebarNavProps {
  activeTeam: TeamDto;
  onNavigate: () => void;
}

const CONNECT_ICON = <LinkIcon className="size-4.5 shrink-0" />;
const BILLING_ICON = <CreditCardIcon className="size-4.5 shrink-0" />;

function canOpenBilling({ accessState, viewerRole }: TeamDto): boolean {
  return viewerRole === "owner" || (accessState === "normal" && canManageTeam(viewerRole));
}

export function SidebarNav({ activeTeam, onNavigate }: Readonly<SidebarNavProps>) {
  const pathname = usePathname();
  const connectHref = routes.teamConnect(activeTeam.slug);
  const billingHref = routes.teamBilling(activeTeam.slug);

  return (
    <nav aria-label="Sidebar" className="flex flex-col gap-0.5">
      <SidebarNavItem
        href={connectHref}
        icon={CONNECT_ICON}
        label="Connect"
        onClick={onNavigate}
        tone={pathname === connectHref ? "active" : "default"}
      />
      {canOpenBilling(activeTeam) ? (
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

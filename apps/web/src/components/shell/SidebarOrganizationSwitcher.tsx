"use client";

import { ChevronUpDownIcon } from "@heroicons/react/24/outline";
import type { OrganizationDto } from "@huglead/shared/dtos";
import { ActionHint, Button, cn, MenuItem, MenuPanel, useDismissable } from "@huglead/ui";
import { usePathname } from "next/navigation";
import { useCallback } from "react";
import { useOrganizations } from "../../hooks/useOrganizations";
import { useTruncatedText } from "../../hooks/useTruncatedText";
import { organizationSwitchHref } from "../../lib/organization-switch";
import { LogoTile } from "../LogoTile";
import { OrganizationAccessChip } from "../organizations/OrganizationAccessChip";

interface SidebarOrganizationSwitcherProps {
  activeOrganization: OrganizationDto;
  collapsed: boolean;
  onNavigate: () => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}

interface OrganizationSwitcherRowProps {
  active: boolean;
  href: string;
  onNavigate: () => void;
  organization: OrganizationDto;
}

function OrganizationSwitcherRow({
  active,
  href,
  onNavigate,
  organization,
}: Readonly<OrganizationSwitcherRowProps>) {
  const { ref, truncated } = useTruncatedText<HTMLAnchorElement>(organization.name);

  return (
    <ActionHint className="flex flex-col" hint={truncated ? organization.name : null}>
      <MenuItem
        aria-current={active ? "true" : undefined}
        className="gap-2"
        href={href}
        onClick={onNavigate}
        ref={ref}
        selected={active}
      >
        <span className="min-w-0 flex-1 truncate" data-truncates="">
          {organization.name}
        </span>
        <OrganizationAccessChip accessState={organization.accessState} />
      </MenuItem>
    </ActionHint>
  );
}

export function SidebarOrganizationSwitcher({
  activeOrganization,
  collapsed,
  onNavigate,
  onOpenChange,
  open,
}: Readonly<SidebarOrganizationSwitcherProps>) {
  const { data: organizations } = useOrganizations();
  const pathname = usePathname();
  const trigger = useTruncatedText<HTMLButtonElement>(activeOrganization.name);

  useDismissable(
    open,
    useCallback(() => onOpenChange(false), [onOpenChange]),
  );

  return (
    <div className="relative shrink-0" onClick={(event) => event.stopPropagation()}>
      <ActionHint
        className="flex flex-col"
        hint={trigger.truncated && !open ? activeOrganization.name : null}
      >
        <Button
          aria-expanded={open}
          className={cn(
            "h-11 w-full min-w-0 justify-start gap-2.5 pr-2.5 pl-2",
            collapsed ? "justify-center" : null,
          )}
          color="neutral"
          data-popup-open={open ? "" : undefined}
          onClick={() => onOpenChange(!open)}
          ref={trigger.ref}
          variant="plain"
        >
          <LogoTile />

          {collapsed ? null : (
            <>
              <span
                className="min-w-0 flex-1 truncate text-left text-card/5 font-semibold text-fg"
                data-truncates=""
              >
                {activeOrganization.name}
              </span>
              <ChevronUpDownIcon />
            </>
          )}
        </Button>
      </ActionHint>

      <MenuPanel className="top-full left-0 z-30 mt-1 w-66 origin-top-left" open={open}>
        {organizations?.map((organization) => (
          <OrganizationSwitcherRow
            active={organization.id === activeOrganization.id}
            href={organizationSwitchHref(pathname, activeOrganization.slug, organization.slug)}
            key={organization.id}
            onNavigate={onNavigate}
            organization={organization}
          />
        ))}
      </MenuPanel>
    </div>
  );
}

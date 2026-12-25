"use client";

import { ChevronUpDownIcon, Cog6ToothIcon, PlusIcon } from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import type { OrganizationDto } from "@huglead/shared/dtos";
import {
  ActionHint,
  Button,
  ButtonIcon,
  cn,
  MenuItem,
  MenuPanel,
  useDismissable,
} from "@huglead/ui";
import { usePathname } from "next/navigation";
import { useCallback } from "react";
import { useOrganizations } from "../../hooks/useOrganizations";
import { useTruncatedText } from "../../hooks/useTruncatedText";
import { organizationSwitchHref } from "../../lib/organization-switch";
import { OrganizationAccessChip } from "../organizations/OrganizationAccessChip";
import { OrganizationTile } from "../OrganizationTile";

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
    <li className="relative shrink-0">
      <ActionHint className="flex flex-col" hint={truncated ? organization.name : null}>
        <MenuItem
          aria-current={active ? "true" : undefined}
          className="h-9 gap-2 py-0 pr-10 pointer-coarse:h-11"
          href={href}
          onClick={onNavigate}
          ref={ref}
          selected={active}
        >
          <OrganizationTile
            className="size-6 text-xs"
            logoUrl={organization.logoUrl}
            name={organization.name}
          />
          <span className="min-w-0 flex-1 truncate" data-truncates="">
            {organization.name}
          </span>
          <OrganizationAccessChip organization={organization} />
        </MenuItem>
      </ActionHint>

      <ActionHint className="absolute inset-y-0 right-1 items-center" hint="Organization settings">
        <ButtonIcon
          aria-label={`${organization.name} settings`}
          href={routes.organizationSettings(organization.slug)}
          onClick={onNavigate}
          prefetch={false}
          variant="row"
        >
          <Cog6ToothIcon />
        </ButtonIcon>
      </ActionHint>
    </li>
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
          <OrganizationTile logoUrl={activeOrganization.logoUrl} name={activeOrganization.name} />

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

      <MenuPanel
        className={cn(
          "top-full left-0 z-30 mt-1 max-h-[calc(100dvh-5rem-var(--consent-height,0px))] w-full",
          "origin-top-left lg:w-74",
        )}
        open={open}
      >
        <ul
          aria-label="Organizations"
          className={cn(
            "flex min-h-0 scrollbar-subtle flex-col gap-px overflow-x-hidden overflow-y-auto",
            "overscroll-contain",
          )}
        >
          {organizations?.map((organization) => (
            <OrganizationSwitcherRow
              active={organization.id === activeOrganization.id}
              href={organizationSwitchHref(pathname, activeOrganization.slug, organization.slug)}
              key={organization.id}
              onNavigate={onNavigate}
              organization={organization}
            />
          ))}
        </ul>
        <div className="my-1.25 h-px shrink-0 bg-border" />
        <MenuItem
          className="h-9 shrink-0 gap-2 py-0 pointer-coarse:h-11"
          href={routes.onboardingNewOrganization}
          onClick={onNavigate}
        >
          <span className="grid size-6 shrink-0 place-items-center">
            <PlusIcon className="size-4" />
          </span>
          <span>New organization</span>
        </MenuItem>
      </MenuPanel>
    </div>
  );
}

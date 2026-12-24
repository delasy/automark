"use client";

import {
  ArrowRightStartOnRectangleIcon,
  ChevronUpDownIcon,
  Cog6ToothIcon,
  HomeIcon,
  MegaphoneIcon,
  QuestionMarkCircleIcon,
} from "@heroicons/react/24/outline";
import { emails, routes } from "@huglead/shared/constants";
import { ActionHint, Button, cn, MenuPanel, useDismissable } from "@huglead/ui";
import { useCallback } from "react";
import { useSessionViewer } from "../../hooks/useSessionUser";
import { useTruncatedText } from "../../hooks/useTruncatedText";
import { AccountAvatar } from "../account/AccountAvatar";
import { SidebarNavItem } from "./SidebarNavItem";

const SUPPORT_HREF = `mailto:${emails.support}`;

interface SidebarAccountProps {
  collapsed: boolean;
  disabledReasonId: string;
  disabledTeamActions: boolean;
  onNavigate: () => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}

interface SidebarAccountTriggerProps {
  collapsed: boolean;
  email: string;
  image: string | null;
  name: string;
  onToggle: () => void;
  open: boolean;
}

export function SidebarAccount({
  collapsed,
  disabledReasonId,
  disabledTeamActions,
  onNavigate,
  onOpenChange,
  open,
}: Readonly<SidebarAccountProps>) {
  const { signOut, user } = useSessionViewer();

  useDismissable(
    open,
    useCallback(() => onOpenChange(false), [onOpenChange]),
  );

  const handleLogout = useCallback(async () => {
    onNavigate();
    await signOut();
  }, [onNavigate, signOut]);

  return (
    <div className="relative shrink-0" onClick={(event) => event.stopPropagation()}>
      <MenuPanel
        className={cn(
          "[--account-menu-gap:8px] [--account-menu-top-margin:10px]",
          "bottom-[calc(100%+var(--account-menu-gap))] left-0 w-53.5 overflow-y-auto overscroll-contain",
          "max-h-[calc(100dvh-100%-var(--account-menu-gap)-var(--account-menu-top-margin)-var(--sidebar-bottom-pad)-env(safe-area-inset-bottom)-var(--consent-height,0px))]",
        )}
        open={open}
        side="top"
      >
        <SidebarNavItem
          href={routes.home}
          icon={<HomeIcon className="size-4.5 shrink-0" />}
          label="Home page"
          onClick={onNavigate}
          variant="menu"
        />

        <SidebarNavItem
          href={routes.account}
          icon={<Cog6ToothIcon className="size-4.5 shrink-0" />}
          label="Settings"
          onClick={onNavigate}
          variant="menu"
        />

        <SidebarNavItem
          href={routes.changelog}
          icon={<MegaphoneIcon className="size-4.5 shrink-0" />}
          label="Changelog"
          onClick={onNavigate}
          variant="menu"
        />

        <SidebarNavItem
          disabled={disabledTeamActions}
          disabledReasonId={disabledReasonId}
          external="sameTab"
          href={SUPPORT_HREF}
          icon={<QuestionMarkCircleIcon className="size-4.5 shrink-0" />}
          label="Support"
          onClick={onNavigate}
          variant="menu"
        />

        <div className="my-1.25 h-px shrink-0 bg-border" />

        <SidebarNavItem
          icon={<ArrowRightStartOnRectangleIcon className="size-4.5 shrink-0" />}
          label="Log out"
          onClick={handleLogout}
          tone="danger"
          variant="menu"
        />
      </MenuPanel>

      <SidebarAccountTrigger
        collapsed={collapsed}
        email={user?.email ?? ""}
        image={user?.image ?? null}
        name={user?.name ?? "Account"}
        onToggle={() => onOpenChange(!open)}
        open={open}
      />
    </div>
  );
}

function SidebarAccountTrigger({
  collapsed,
  email,
  image,
  name,
  onToggle,
  open,
}: Readonly<SidebarAccountTriggerProps>) {
  const hint = email.length > 0 ? `${name} · ${email}` : name;
  const trigger = useTruncatedText<HTMLButtonElement>(hint);

  return (
    <ActionHint className="flex flex-col" hint={trigger.truncated && !open ? hint : null}>
      <Button
        aria-expanded={open}
        aria-label={email.length > 0 ? `${name}, ${email}` : name}
        className={cn(
          "h-13.25 w-full justify-start gap-2 pr-1.5 pl-2",
          collapsed ? "justify-center" : null,
        )}
        color="neutral"
        data-popup-open={open ? "" : undefined}
        onClick={onToggle}
        ref={trigger.ref}
        variant="plain"
      >
        <AccountAvatar className="size-8" image={image} name={name} shape="round" />

        {collapsed ? null : (
          <>
            <span className="flex min-w-0 flex-1 flex-col items-start">
              <span
                className="w-full truncate text-left text-sm/5 font-semibold text-fg"
                data-truncates=""
              >
                {name}
              </span>
              {email.length > 0 ? (
                <span
                  className="w-full truncate text-left text-xs/4.25 font-normal text-sidebar-muted"
                  data-truncates=""
                >
                  {email}
                </span>
              ) : null}
            </span>
            <ChevronUpDownIcon />
          </>
        )}
      </Button>
    </ActionHint>
  );
}

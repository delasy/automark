"use client";

import {
  ArrowRightIcon,
  ArrowRightStartOnRectangleIcon,
  ChevronDownIcon,
} from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import { ActionHint, Button, cn, Link, MenuItem, MenuPanel, useDismissable } from "@huglead/ui";
import { useCallback, useId, useRef, useState } from "react";
import { useOrganizations } from "../../hooks/useOrganizations";
import { useSessionViewer } from "../../hooks/useSessionUser";
import { AccountAvatar } from "../account/AccountAvatar";
import { siteLinkFocusClassName } from "../layouts/site-nav.constant";
import { LogoLockup } from "../LogoLockup";

export function OnboardingTopBar() {
  const { signOut, user } = useSessionViewer();
  const { data: organizations } = useOrganizations();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const close = useCallback(() => {
    if (panelRef.current?.contains(document.activeElement) === true) {
      triggerRef.current?.focus();
    }

    setOpen(false);
  }, []);

  useDismissable(open, close);

  const handleLogout = useCallback(async () => {
    close();
    await signOut();
  }, [close, signOut]);

  const email = user?.email ?? "";
  const finishedOrganizations =
    organizations?.filter(({ onboardingRequired }) => !onboardingRequired) ?? [];

  return (
    <header className="flex h-16 shrink-0 items-center gap-4 px-4 sm:h-site-header sm:gap-5 sm:px-8">
      <ActionHint className="shrink-0" hint="Huglead home">
        <Link
          aria-label="Huglead home"
          className={cn("flex items-center rounded-chip", siteLinkFocusClassName)}
          href={routes.home}
        >
          <LogoLockup />
        </Link>
      </ActionHint>

      {email.length === 0 ? null : (
        <div
          className="relative ml-auto flex min-w-0 justify-end sm:-mr-3"
          onClick={(event) => event.stopPropagation()}
        >
          <ActionHint className="max-w-full min-w-0" hint={open ? null : email}>
            <Button
              aria-controls={menuId}
              aria-expanded={open}
              className="max-w-full min-w-0 shrink max-sm:size-8 max-sm:px-0 sm:gap-2 sm:px-3"
              color="neutral"
              data-popup-open={open ? "" : undefined}
              onClick={() => setOpen((previous) => !previous)}
              ref={triggerRef}
              shape="pill"
              variant="plain"
            >
              <AccountAvatar
                className="size-8 sm:hidden"
                decorative
                image={user?.image}
                name={user?.name ?? ""}
                shape="round"
              />
              <span className="min-w-0 truncate font-normal max-sm:sr-only">
                Logged in as <span className="font-medium text-fg">{email}</span>
              </span>
              <ChevronDownIcon className="max-sm:hidden" />
            </Button>
          </ActionHint>

          <MenuPanel
            className={cn(
              "top-full right-0 z-30 mt-1.5 max-h-[calc(100dvh-5rem)] max-w-72 min-w-44",
              "overflow-y-auto overscroll-contain sm:right-3",
            )}
            id={menuId}
            open={open}
            ref={panelRef}
          >
            {finishedOrganizations.map((organization) => (
              <MenuItem
                href={routes.organizationConnect(organization.slug)}
                key={organization.id}
                onClick={close}
              >
                <ArrowRightIcon className="size-4 shrink-0" />
                <span className="min-w-0 truncate">Go to {organization.name}</span>
              </MenuItem>
            ))}
            {finishedOrganizations.length > 0 ? (
              <div className="my-1.25 h-px shrink-0 bg-border" />
            ) : null}
            <MenuItem onClick={handleLogout} tone="danger">
              <ArrowRightStartOnRectangleIcon className="size-4 flex-shrink-0" />
              <span>Log out</span>
            </MenuItem>
          </MenuPanel>
        </div>
      )}
    </header>
  );
}

"use client";

import { ArrowRightStartOnRectangleIcon, ChevronDownIcon } from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import {
  ActionHint,
  Button,
  Link,
  MenuItem,
  MenuPanel,
  MonoLabel,
  Text,
  useDismissable,
} from "@huglead/ui";
import { useCallback, useId, useRef, useState } from "react";
import { useSession } from "../../hooks/useSession";
import { useSessionViewer } from "../../hooks/useSessionUser";
import { LogoLockup } from "../LogoLockup";

export function OnboardingTopBar() {
  const session = useSession();
  const { signOut } = useSessionViewer();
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

  const email = session.data?.user.email ?? "";

  return (
    <header className="flex h-16 shrink-0 items-center gap-4 px-5 sm:px-8">
      <ActionHint className="shrink-0" hint="Huglead home">
        <Link aria-label="Huglead home" className="flex items-center" href={routes.home}>
          <LogoLockup />
        </Link>
      </ActionHint>

      {email.length === 0 ? null : (
        <div
          className="relative ml-auto flex min-w-0 justify-end"
          onClick={(event) => event.stopPropagation()}
        >
          <ActionHint className="max-w-full min-w-0" hint={open ? null : email}>
            <Button
              aria-controls={menuId}
              aria-expanded={open}
              className="max-w-full min-w-0 shrink px-3"
              color="neutral"
              data-popup-open={open ? "" : undefined}
              onClick={() => setOpen((previous) => !previous)}
              ref={triggerRef}
              size="xl"
              variant="plain"
            >
              <span className="flex min-w-0 flex-col items-start text-left">
                <MonoLabel as="span" className="hidden text-fg-subtle uppercase sm:block">
                  Logged in as
                </MonoLabel>
                <Text as="span" className="max-w-full truncate text-sm font-normal text-fg-muted">
                  {email}
                </Text>
              </span>
              <ChevronDownIcon className="size-4 flex-shrink-0 text-fg-subtle" />
            </Button>
          </ActionHint>

          <MenuPanel
            className="top-full right-0 z-30 mt-1.5 min-w-44"
            id={menuId}
            open={open}
            ref={panelRef}
          >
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

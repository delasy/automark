"use client";

import {
  ArrowRightStartOnRectangleIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
} from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import type { TeamDto } from "@huglead/shared/dtos";
import {
  ActionHint,
  Button,
  cn,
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
import { useTeams } from "../../hooks/useTeams";
import { siteLinkFocusClassName } from "../layouts/site-nav.constant";
import { LogoLockup } from "../LogoLockup";

interface OnboardingTopBarProps {
  activeTeamId: string | null;
  returnTeamId?: string;
}

function resolveReturnTeam(
  teams: ReadonlyArray<TeamDto> | undefined,
  activeTeamId: string | null,
  returnTeamId: string | undefined,
): TeamDto | null {
  const eligible = teams?.filter((team) => team.id !== activeTeamId && !team.onboardingRequired);

  return eligible?.find((team) => team.id === returnTeamId) ?? eligible?.[0] ?? null;
}

export function OnboardingTopBar({ activeTeamId, returnTeamId }: Readonly<OnboardingTopBarProps>) {
  const { data: teams } = useTeams();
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
  const returnTeam = resolveReturnTeam(teams, activeTeamId, returnTeamId);

  return (
    <header className="flex h-16 shrink-0 items-center gap-4 px-5 sm:px-8">
      <ActionHint className="shrink-0" hint="Huglead home">
        <Link
          aria-label="Huglead home"
          className={cn("flex items-center rounded-chip", siteLinkFocusClassName)}
          href={routes.home}
        >
          <LogoLockup />
        </Link>
      </ActionHint>

      {returnTeam === null ? null : (
        <ActionHint className="min-w-0" hint={`Back to ${returnTeam.name}`}>
          <Link
            className={cn(
              "flex min-w-0 items-center gap-1.5 rounded-chip text-sm text-fg-soft transition",
              "hover:text-fg hover:no-underline",
              siteLinkFocusClassName,
            )}
            href={routes.teamHome(returnTeam.slug)}
          >
            <ChevronLeftIcon className="size-4 flex-shrink-0" />
            <span className="min-w-0 truncate">{`Back to ${returnTeam.name}`}</span>
          </Link>
        </ActionHint>
      )}

      {email.length === 0 ? null : (
        <div
          className="relative ml-auto flex min-w-0 justify-end"
          onClick={(event) => event.stopPropagation()}
        >
          <ActionHint className="max-w-full min-w-0" hint={open ? null : email}>
            <Button
              aria-controls={menuId}
              aria-expanded={open}
              className="h-11 max-w-full min-w-0 shrink px-3"
              color="neutral"
              data-popup-open={open ? "" : undefined}
              onClick={() => setOpen((previous) => !previous)}
              ref={triggerRef}
              variant="plain"
            >
              <span className="flex min-w-0 flex-col items-start text-left">
                <MonoLabel as="span" className="hidden text-chip/4.5 text-fg-soft sm:block">
                  Logged in as
                </MonoLabel>
                <Text as="span" className="max-w-full truncate text-sm/4.5 text-fg">
                  {email}
                </Text>
              </span>
              <ChevronDownIcon />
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

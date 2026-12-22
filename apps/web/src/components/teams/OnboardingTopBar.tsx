"use client";

import { routes } from "@automark/shared/constants";
import type { TeamDto } from "@automark/shared/dtos";
import {
  ActionHint,
  Button,
  Link,
  MenuItem,
  MenuPanel,
  MonoLabel,
  Text,
  useDismissable,
} from "@automark/ui";
import {
  ArrowRightStartOnRectangleIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
} from "@heroicons/react/24/outline";
import { useCallback, useId, useRef, useState } from "react";
import { useSession } from "../../hooks/useSession";
import { useSessionViewer } from "../../hooks/useSessionUser";
import { useTeams } from "../../hooks/useTeams";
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
      <ActionHint className="shrink-0" hint="Automark home">
        <Link aria-label="Automark home" className="flex items-center" href={routes.home}>
          <LogoLockup />
        </Link>
      </ActionHint>

      {returnTeam === null ? null : (
        <ActionHint className="min-w-0" hint={`Back to ${returnTeam.name}`}>
          <Link
            className="flex min-w-0 items-center gap-1.5 text-sm text-fg-muted no-underline transition hover:text-fg"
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

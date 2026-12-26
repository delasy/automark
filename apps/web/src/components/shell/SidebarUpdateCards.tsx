"use client";

import { XMarkIcon } from "@heroicons/react/24/outline";
import type { ChangelogCard } from "@huglead/shared/changelog";
import { routes } from "@huglead/shared/constants";
import { ActionHint, ButtonIcon, cn, Link } from "@huglead/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { useChangelogDismissed } from "../../hooks/useChangelogDismissed";
import { useSessionUser } from "../../hooks/useSessionUser";
import { isChangedAfter } from "../../lib/changelog-news";

interface SidebarUpdateCardsProps {
  cards: ReadonlyArray<ChangelogCard>;
  collapsed: boolean;
}

const LEAVE_MS = 160;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const CARD_LINK_CLASS = cn(
  "flex flex-col gap-0.75 rounded-[inherit] py-3.25 pr-9 pl-3.5 hover:no-underline",
  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
);

interface SidebarCardLinkProps {
  card: ChangelogCard;
}

function SidebarCardLink({ card }: Readonly<SidebarCardLinkProps>) {
  return (
    <Link
      aria-label={`${card.title}. ${card.description}`}
      className={CARD_LINK_CLASS}
      href={`${routes.changelog}#${card.id}`}
    >
      <span className="text-label/5 font-semibold wrap-break-word text-fg">{card.title}</span>
      <span className="text-dense/4.75 text-sidebar-muted">{card.description}</span>
    </Link>
  );
}

export function SidebarUpdateCards({ cards, collapsed }: Readonly<SidebarUpdateCardsProps>) {
  const { dismiss, dismissedIds } = useChangelogDismissed();
  const user = useSessionUser();
  const [leavingId, setLeavingId] = useState<string | null>(null);
  const [risesIn, setRisesIn] = useState(false);
  const leaveTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (leaveTimer.current !== null) {
        window.clearTimeout(leaveTimer.current);
      }
    },
    [],
  );

  const handleDismiss = useCallback(
    (id: string) => {
      setRisesIn(true);

      if (window.matchMedia(REDUCED_MOTION_QUERY).matches) {
        dismiss(id);
        return;
      }

      setLeavingId(id);
      leaveTimer.current = window.setTimeout(() => {
        leaveTimer.current = null;
        setLeavingId(null);
        dismiss(id);
      }, LEAVE_MS);
    },
    [dismiss],
  );

  if (collapsed || dismissedIds === null || user === null) {
    return null;
  }

  const topCard = cards.find(
    (card) => !dismissedIds.has(card.id) && isChangedAfter(card, user.createdAt),
  );

  if (topCard === undefined) {
    return null;
  }

  const leaving = leavingId === topCard.id;

  return (
    <div className="mb-2.5 flex shrink-0 flex-col">
      <div
        className={cn(
          "relative flex w-full flex-col rounded-card bg-white/72 ring ring-border-sky/60",
          "transition-[translate,opacity,scale] ease-quick",
          leaving ? "pointer-events-none -translate-x-3 opacity-0 duration-160" : "duration-260",
          risesIn && !leaving ? "ease-arrival starting:translate-y-1.5 starting:scale-97" : null,
        )}
        key={topCard.id}
      >
        <SidebarCardLink card={topCard} />

        <ActionHint className="absolute top-2.25 right-2" hint="Dismiss">
          <ButtonIcon
            aria-label={`Dismiss "${topCard.title}"`}
            onClick={() => handleDismiss(topCard.id)}
            size="xs"
          >
            <XMarkIcon className="size-4" />
          </ButtonIcon>
        </ActionHint>
      </div>
    </div>
  );
}

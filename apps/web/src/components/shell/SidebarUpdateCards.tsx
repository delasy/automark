"use client";

import type { ChangelogCard } from "@automark/shared/changelog";
import { routes } from "@automark/shared/constants";
import { ActionHint, ButtonIcon, cn, Link } from "@automark/ui";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { useCallback, useEffect, useRef, useState } from "react";
import { useChangelogDismissed } from "../../hooks/useChangelogDismissed";

interface SidebarUpdateCardsProps {
  cards: ReadonlyArray<ChangelogCard>;
  collapsed: boolean;
}

const LEAVE_MS = 160;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const CARD_LINK_CLASS = cn(
  "flex flex-col gap-1 rounded-[inherit] p-3 pr-8",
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
      <span className="text-dense/4 font-semibold wrap-break-word text-fg">{card.title}</span>
      <span className="line-clamp-2 text-xs/4 text-fg-muted">{card.description}</span>
    </Link>
  );
}

export function SidebarUpdateCards({ cards, collapsed }: Readonly<SidebarUpdateCardsProps>) {
  const { dismiss, dismissedIds } = useChangelogDismissed();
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

  if (collapsed || dismissedIds === null) {
    return null;
  }

  const topCard = cards.find((card) => !dismissedIds.has(card.id));

  if (topCard === undefined) {
    return null;
  }

  const leaving = leavingId === topCard.id;

  return (
    <div className="mb-1 flex shrink-0 flex-col">
      <div
        className={cn(
          "relative flex w-full flex-col rounded-card bg-bg-lifted shadow-lift",
          "transition-[translate,opacity,scale] ease-quick",
          leaving ? "pointer-events-none -translate-x-3 opacity-0 duration-160" : "duration-260",
          risesIn && !leaving ? "ease-arrival starting:translate-y-1.5 starting:scale-97" : null,
        )}
        key={topCard.id}
      >
        <SidebarCardLink card={topCard} />

        <ActionHint className="absolute top-1.5 right-1.5" hint="Dismiss">
          <ButtonIcon
            aria-label={`Dismiss "${topCard.title}"`}
            onClick={() => handleDismiss(topCard.id)}
            size="xs"
          >
            <XMarkIcon className="size-3" />
          </ButtonIcon>
        </ActionHint>
      </div>
    </div>
  );
}

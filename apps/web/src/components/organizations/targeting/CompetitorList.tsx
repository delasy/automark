"use client";

import { TrashIcon } from "@heroicons/react/24/outline";
import { ButtonIcon, Text } from "@huglead/ui";
import { useId } from "react";
import { useRemovableItems } from "../../../hooks/useRemovableItems";
import { competitorAddress, type Competitor } from "../../../lib/competitors";

interface CompetitorListProps {
  competitors: readonly Competitor[];
  isReadOnly: boolean;
  onLastRemoved: () => void;
  onRemove: (index: number) => void;
}

export function CompetitorList({
  competitors,
  isReadOnly,
  onLastRemoved,
  onRemove,
}: Readonly<CompetitorListProps>) {
  const listId = useId();
  const { listRef, remove } = useRemovableItems({
    count: competitors.length,
    onLastRemoved,
    onRemove,
  });

  return (
    <ul className="flex flex-col divide-y divide-border" ref={listRef}>
      {competitors.map((competitor, index) => {
        const { name } = competitor;
        const address = competitorAddress(competitor);
        const addressId = `${listId}-${String(index)}`;

        return (
          <li className="flex min-h-14 items-center gap-3 py-2" key={index}>
            <div className="min-w-0 flex-1">
              <Text className="font-medium wrap-anywhere">{name}</Text>
              {address === null ? null : (
                <Text className="truncate text-dense/4.5 text-fg-muted" id={addressId}>
                  {address}
                </Text>
              )}
            </div>
            {isReadOnly ? null : (
              <ButtonIcon
                aria-describedby={address === null ? undefined : addressId}
                aria-label={`Remove ${name}`}
                data-remove=""
                onClick={() => remove(index)}
                size="md"
                variant="danger-hover"
              >
                <TrashIcon />
              </ButtonIcon>
            )}
          </li>
        );
      })}
    </ul>
  );
}

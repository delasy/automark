"use client";

import { TrashIcon } from "@heroicons/react/24/outline";
import type { CompanyMatchDto, ProductDto } from "@huglead/shared/dtos";
import { ButtonIcon, cn, Text } from "@huglead/ui";
import { useId } from "react";
import { useRemovableItems } from "../../../hooks/useRemovableItems";
import { competitorAddress, missingPageText, type Competitor } from "../../../lib/competitors";
import { CompetitorPage } from "./CompetitorPage";

interface CompetitorListProps {
  canSearch: boolean;
  competitors: readonly Competitor[];
  isReadOnly: boolean;
  onChoosePage: (
    competitor: Competitor,
    company: Pick<CompanyMatchDto, "linkedinUrl" | "name">,
  ) => void;
  onLastRemoved: () => void;
  onRemove: (index: number) => void;
  organizationId: string;
  product: ProductDto | null;
}

export function CompetitorList({
  canSearch,
  competitors,
  isReadOnly,
  onChoosePage,
  onLastRemoved,
  onRemove,
  organizationId,
  product,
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
        const missing = missingPageText(competitor, product);

        return (
          <li className="flex min-h-14 items-center gap-3 py-2" key={index}>
            <div className="min-w-0 flex-1">
              <Text className="font-medium wrap-anywhere">{name}</Text>
              {address === null ? null : (
                <Text className="truncate text-dense/4.5 text-fg-muted" id={addressId}>
                  {address}
                </Text>
              )}
              {missing === null ? null : isReadOnly ? (
                <Text className="text-dense/4.5 text-fg-muted">{missing}</Text>
              ) : (
                <CompetitorPage
                  canSearch={canSearch}
                  competitor={competitor}
                  key={name}
                  missing={missing}
                  onChoose={(company) => onChoosePage(competitor, company)}
                  organizationId={organizationId}
                />
              )}
            </div>
            {isReadOnly ? null : (
              <ButtonIcon
                aria-describedby={address === null ? undefined : addressId}
                aria-label={`Remove ${name}`}
                className={cn(missing === null ? null : "self-start")}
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

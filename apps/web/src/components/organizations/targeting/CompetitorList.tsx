"use client";

import { TrashIcon } from "@heroicons/react/24/outline";
import type { CompanyMatchDto, ProductDto } from "@huglead/shared/dtos";
import { ButtonIcon, cn, Text } from "@huglead/ui";
import { useId } from "react";
import { useRemovableItems } from "../../../hooks/useRemovableItems";
import {
  competitorAddress,
  missingLinks,
  missingLinkText,
  type Competitor,
} from "../../../lib/competitors";
import { CompetitorPage } from "./CompetitorPage";
import { CompetitorXAccount } from "./CompetitorXAccount";

interface CompetitorListProps {
  canSearch: boolean;
  competitors: readonly Competitor[];
  isReadOnly: boolean;
  isXAccountWanted: (competitor: Competitor) => boolean;
  onAddXAccount: (competitor: Competitor, xHandle: string) => void;
  onChoosePage: (
    competitor: Competitor,
    company: Pick<CompanyMatchDto, "linkedinUrl" | "name">,
  ) => void;
  onLastRemoved: () => void;
  onRemove: (index: number) => void;
  onTypeXAccount: (competitor: Competitor) => void;
  organizationId: string;
  product: ProductDto | null;
}

export function CompetitorList({
  canSearch,
  competitors,
  isReadOnly,
  isXAccountWanted,
  onAddXAccount,
  onChoosePage,
  onLastRemoved,
  onRemove,
  onTypeXAccount,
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
        const { name, xHandle } = competitor;
        const address = competitorAddress(competitor);
        const isDescribed = address !== null || xHandle !== null;
        const addressId = `${listId}-${String(index)}`;
        const missing = missingLinks(competitor, product);

        return (
          <li className="flex min-h-14 items-center gap-3 py-2" key={index}>
            <div className="min-w-0 flex-1">
              <Text className="font-medium wrap-anywhere">{name}</Text>
              {isDescribed ? (
                <Text className="flex gap-2 text-dense/4.5 text-fg-muted" id={addressId}>
                  {address === null ? null : <span className="truncate">{address}</span>}
                  {xHandle === null ? null : <span className="shrink-0">@{xHandle}</span>}
                </Text>
              ) : null}
              {missing.length === 0 ? null : isReadOnly ? (
                <Text className="text-dense/4.5 text-fg-muted">
                  {missing.map((link) => missingLinkText[link]).join(" ")}
                </Text>
              ) : (
                <div className="flex flex-col gap-2">
                  {missing.includes("linkedin") ? (
                    <CompetitorPage
                      canSearch={canSearch}
                      competitor={competitor}
                      key={`linkedin-${name}`}
                      onChoose={(company) => onChoosePage(competitor, company)}
                      organizationId={organizationId}
                    />
                  ) : null}
                  {missing.includes("x") ? (
                    <CompetitorXAccount
                      canSearch={canSearch}
                      competitor={competitor}
                      isWanted={isXAccountWanted(competitor)}
                      key={`x-${name}`}
                      onAdd={(handle) => onAddXAccount(competitor, handle)}
                      onTypeIn={() => onTypeXAccount(competitor)}
                      organizationId={organizationId}
                    />
                  ) : null}
                </div>
              )}
            </div>
            {isReadOnly ? null : (
              <ButtonIcon
                aria-describedby={isDescribed ? addressId : undefined}
                aria-label={`Remove ${name}`}
                className={cn(missing.length === 0 ? null : "self-start")}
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

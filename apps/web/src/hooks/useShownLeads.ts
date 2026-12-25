"use client";

import type { LeadDetailsDto, LeadListDto, LeadSummaryDto } from "@huglead/shared/dtos";
import { useState } from "react";
import { addChangedLead, type ChangedLead, withChangedLeads } from "../lib/changed-leads";
import { leadsHref, type LeadsView } from "../lib/leads-view";

interface FetchedLeads {
  data: LeadListDto | undefined;
  dataUpdatedAt: number;
  isPlaceholderData: boolean;
}

interface UseShownLeads {
  onChanged: (lead: LeadDetailsDto) => void;
  shown: LeadSummaryDto[];
}

interface ViewChanges {
  changed: ChangedLead[];
  viewKey: string;
}

export function useShownLeads(
  { data: list, dataUpdatedAt, isPlaceholderData }: FetchedLeads,
  { page, status }: Pick<LeadsView, "page" | "status">,
): UseShownLeads {
  const viewKey = leadsHref("", { page, status });
  const [changes, setChanges] = useState<ViewChanges>({ changed: [], viewKey });

  if (changes.viewKey !== viewKey) {
    setChanges({ changed: [], viewKey });
  }

  const shown = withChangedLeads(list?.leads ?? [], changes.changed, dataUpdatedAt);

  return {
    onChanged: (lead) => {
      const changedAt = Date.now();

      setChanges((current) =>
        current.viewKey === viewKey && !isPlaceholderData
          ? { changed: addChangedLead(current.changed, shown, lead, changedAt), viewKey }
          : current,
      );
    },
    shown,
  };
}

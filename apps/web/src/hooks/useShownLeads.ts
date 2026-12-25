"use client";

import type { LeadDetailsDto, LeadListDto, LeadSummaryDto } from "@huglead/shared/dtos";
import { useState } from "react";
import { addChangedLead, type ChangedLead, withChangedLeads } from "../lib/changed-leads";
import { leadsHref, type LeadsView } from "../lib/leads-view";

interface UseShownLeads {
  onChanged: (lead: LeadDetailsDto) => void;
  shown: LeadSummaryDto[];
}

interface ViewChanges {
  changed: ChangedLead[];
  viewKey: string;
}

const NOTHING_CHANGED: ChangedLead[] = [];

export function useShownLeads(
  list: LeadListDto | undefined,
  fetchedAt: number,
  { page, status }: Pick<LeadsView, "page" | "status">,
): UseShownLeads {
  const viewKey = leadsHref("", { page, status });
  const [changes, setChanges] = useState<ViewChanges>({ changed: NOTHING_CHANGED, viewKey });
  const changed = changes.viewKey === viewKey ? changes.changed : NOTHING_CHANGED;
  const shown = withChangedLeads(list?.leads ?? [], changed, fetchedAt);

  return {
    onChanged: (lead) => {
      const changedAt = Date.now();

      setChanges((current) => {
        const earlier = current.viewKey === viewKey ? current.changed : NOTHING_CHANGED;
        return { changed: addChangedLead(earlier, shown, lead, changedAt), viewKey };
      });
    },
    shown,
  };
}

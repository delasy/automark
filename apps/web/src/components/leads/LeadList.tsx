"use client";

import type { LeadListDto, LeadStatus } from "@huglead/shared/dtos";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@huglead/ui";
import type { ReactNode } from "react";
import { leadStatusLabels } from "../../lib/lead-labels";
import { leadsHref, leadStatusFilters, readLeadsView, type LeadsView } from "../../lib/leads-view";
import { LEAD_PANEL_CLASS } from "./lead-list-styles";
import { LeadListPager } from "./LeadListPager";
import { LeadListPanel } from "./LeadListPanel";
import { LeadRow } from "./LeadRow";
import { LeadsEmptyState } from "./LeadsEmptyState";

interface LeadListProps {
  list: LeadListDto;
  onOpenLead: (leadId: string) => void;
  onShowStatus: (status: LeadStatus | null) => void;
  organizationSlug: string;
  updating: boolean;
  view: LeadsView;
}

interface LeadFilterTabProps {
  children: ReactNode;
  count: number;
  value: string;
}

const ALL = "all";

function LeadFilterTab({ children, count, value }: Readonly<LeadFilterTabProps>) {
  return (
    <TabsTab value={value}>
      {children} <span className="font-normal text-fg-muted tabular-nums">{count}</span>
    </TabsTab>
  );
}

export function LeadList({
  list,
  onOpenLead,
  onShowStatus,
  organizationSlug,
  updating,
  view,
}: Readonly<LeadListProps>) {
  const { activity, counts, leads } = list;
  const { status } = view;
  const filters = leadStatusFilters(list, status);
  const allCount = Object.values(counts).reduce((sum, count) => sum + count, 0) - counts.rejected;

  const hasFilters = filters.length > 0;

  const content =
    leads.length === 0 ? (
      <LeadsEmptyState
        activity={activity}
        filtered={status !== null}
        framed={!hasFilters}
        organizationSlug={organizationSlug}
      />
    ) : (
      <>
        <LeadListPanel dimmed={updating}>
          {leads.map((lead) => (
            <LeadRow
              href={leadsHref(organizationSlug, { ...view, leadId: lead.id })}
              key={lead.id}
              lead={lead}
              onOpen={onOpenLead}
            />
          ))}
        </LeadListPanel>
        <LeadListPager list={list} organizationSlug={organizationSlug} status={status} />
      </>
    );

  if (!hasFilters) {
    return leads.length === 0 ? content : <div className={LEAD_PANEL_CLASS}>{content}</div>;
  }

  return (
    <Tabs
      className={LEAD_PANEL_CLASS}
      onValueChange={(value: string) =>
        onShowStatus(readLeadsView(new URLSearchParams({ status: value })).status)
      }
      value={status ?? ALL}
    >
      <TabsList aria-label="Status" className="px-4 md:px-5">
        <LeadFilterTab count={allCount} value={ALL}>
          All
        </LeadFilterTab>
        {filters.map((filter) => (
          <LeadFilterTab count={counts[filter]} key={filter} value={filter}>
            {leadStatusLabels[filter]}
          </LeadFilterTab>
        ))}
      </TabsList>
      <TabsPanel value={status ?? ALL}>{content}</TabsPanel>
    </Tabs>
  );
}

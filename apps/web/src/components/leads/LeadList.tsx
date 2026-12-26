"use client";

import type { LeadDetailsDto, LeadListDto, LeadStatus, LeadSummaryDto } from "@huglead/shared/dtos";
import { Tabs, TabsList, TabsPanel, TabsTab, Text } from "@huglead/ui";
import type { ReactNode } from "react";
import { leadStatusLabels } from "../../lib/lead-labels";
import {
  countFoundLeads,
  leadsHref,
  leadStatusFilters,
  readLeadsView,
  type LeadsView,
} from "../../lib/leads-view";
import { SetupDelayed } from "../organizations/product/SetupDelayed";
import { LEAD_PANEL_CLASS } from "./lead-list-styles";
import { LeadListPager } from "./LeadListPager";
import { LeadListPanel } from "./LeadListPanel";
import { LeadRow } from "./LeadRow";
import { LeadsEmptyState } from "./LeadsEmptyState";

interface LeadListProps {
  leads: readonly LeadSummaryDto[];
  list: LeadListDto;
  onChanged: (lead: LeadDetailsDto) => void;
  onOpenLead: (leadId: string) => void;
  onShowStatus: (status: LeadStatus | null) => void;
  organizationId: string;
  organizationSlug: string;
  updating: boolean;
  view: LeadsView;
}

interface LeadFilterTabProps {
  active: boolean;
  children: ReactNode;
  count: number;
  value: string;
}

const ALL = "all";

function revealTab(tab: HTMLElement | null): void {
  tab?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function LeadFilterTab({ active, children, count, value }: Readonly<LeadFilterTabProps>) {
  return (
    <TabsTab
      className="scroll-mx-4 md:scroll-mx-5"
      ref={active ? revealTab : undefined}
      value={value}
    >
      {children} <span className="font-normal text-fg-muted tabular-nums">{count}</span>
    </TabsTab>
  );
}

export function LeadList({
  leads,
  list,
  onChanged,
  onOpenLead,
  onShowStatus,
  organizationId,
  organizationSlug,
  updating,
  view,
}: Readonly<LeadListProps>) {
  const { activity, counts, setupIssue } = list;
  const isSetupDelayed = setupIssue === "delayed";
  const { status } = view;
  const filters = leadStatusFilters(list, status);
  const hasFilters = filters.length > 0;
  const emptyState = (
    <LeadsEmptyState
      activity={activity}
      framed={!hasFilters}
      organizationSlug={organizationSlug}
      setupIssue={setupIssue}
      status={status}
    />
  );

  if (!hasFilters && leads.length === 0) {
    return isSetupDelayed ? <SetupDelayed as="page" /> : emptyState;
  }

  return (
    <>
      {isSetupDelayed ? <SetupDelayed as="note" /> : null}
      <Tabs
        className={LEAD_PANEL_CLASS}
        onValueChange={(value: string) =>
          onShowStatus(readLeadsView(new URLSearchParams({ status: value })).status)
        }
        value={status ?? ALL}
      >
        <TabsList aria-label="Status" className="px-4 md:px-5">
          <LeadFilterTab active={status === null} count={countFoundLeads(list)} value={ALL}>
            All
          </LeadFilterTab>
          {filters.map((filter) => (
            <LeadFilterTab
              active={filter === status}
              count={counts[filter]}
              key={filter}
              value={filter}
            >
              {leadStatusLabels[filter]}
            </LeadFilterTab>
          ))}
        </TabsList>
        <TabsPanel value={status ?? ALL}>
          {leads.length === 0 ? (
            emptyState
          ) : (
            <>
              {status === "hidden" ? (
                <Text className="px-4 py-3 text-fg-soft md:px-5">
                  These leads work at your company or don&apos;t match your targeting.
                </Text>
              ) : null}
              <LeadListPanel dimmed={updating}>
                {leads.map((lead) => (
                  <LeadRow
                    href={leadsHref(organizationSlug, { ...view, leadId: lead.id })}
                    key={lead.id}
                    lead={lead}
                    onChanged={onChanged}
                    onOpen={onOpenLead}
                    organizationId={organizationId}
                  />
                ))}
              </LeadListPanel>
              <LeadListPager list={list} organizationSlug={organizationSlug} status={status} />
            </>
          )}
        </TabsPanel>
      </Tabs>
    </>
  );
}

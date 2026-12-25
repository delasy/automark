"use client";

import { Presence } from "@huglead/ui";
import { useLeads } from "../../hooks/useLeads";
import { useLeadsView } from "../../hooks/useLeadsView";
import { useShownLeads } from "../../hooks/useShownLeads";
import { useActiveOrganization } from "../../providers/ActiveOrganizationProvider";
import { LoadErrorRetry } from "../LoadErrorRetry";
import { AppPage } from "../shell/AppPage";
import { LeadList } from "./LeadList";
import { LeadPanel } from "./LeadPanel";
import { LeadsSkeleton } from "./LeadsSkeleton";
import { LockedLeads } from "./LockedLeads";

function OpenLeads() {
  const { id, slug } = useActiveOrganization();
  const { closeLead, openLead, showStatus, view } = useLeadsView(slug);
  const { data: list, dataUpdatedAt, isError, isPlaceholderData, refetch } = useLeads(id, view);
  const { onChanged, shown } = useShownLeads(list, dataUpdatedAt, view);

  return (
    <>
      {list === undefined ? (
        isError ? (
          <LoadErrorRetry message="We couldn't load your leads." onRetry={() => void refetch()} />
        ) : (
          <LeadsSkeleton />
        )
      ) : (
        <LeadList
          leads={shown}
          list={list}
          onChanged={onChanged}
          onOpenLead={openLead}
          onShowStatus={showStatus}
          organizationId={id}
          organizationSlug={slug}
          updating={isPlaceholderData}
          view={view}
        />
      )}
      <Presence>
        {view.leadId === null ? null : (
          <LeadPanel
            key={view.leadId}
            leadId={view.leadId}
            onChanged={onChanged}
            onClose={closeLead}
            organizationId={id}
            summary={shown.find((lead) => lead.id === view.leadId)}
          />
        )}
      </Presence>
    </>
  );
}

export function LeadsPage() {
  const organization = useActiveOrganization();

  return (
    <AppPage title="Leads">
      {organization.accessState === "normal" ? (
        <OpenLeads key={organization.id} />
      ) : (
        <LockedLeads organization={organization} />
      )}
    </AppPage>
  );
}

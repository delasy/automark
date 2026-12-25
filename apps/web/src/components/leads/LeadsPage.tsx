"use client";

import { Presence } from "@huglead/ui";
import { useLeads } from "../../hooks/useLeads";
import { useLeadsView } from "../../hooks/useLeadsView";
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
  const { data: list, isError, isPlaceholderData, refetch } = useLeads(id, view);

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
          list={list}
          onOpenLead={openLead}
          onShowStatus={showStatus}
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
            onClose={closeLead}
            organizationId={id}
            summary={list?.leads.find((lead) => lead.id === view.leadId)}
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

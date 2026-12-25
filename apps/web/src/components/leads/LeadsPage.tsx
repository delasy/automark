"use client";

import { useLeads } from "../../hooks/useLeads";
import { useLeadsView } from "../../hooks/useLeadsView";
import { useActiveOrganization } from "../../providers/ActiveOrganizationProvider";
import { LoadErrorRetry } from "../LoadErrorRetry";
import { AppPage } from "../shell/AppPage";
import { LeadList } from "./LeadList";
import { LeadsSkeleton } from "./LeadsSkeleton";
import { LockedLeads } from "./LockedLeads";

function OpenLeads() {
  const { id, slug } = useActiveOrganization();
  const { show, view } = useLeadsView(slug);
  const { data: list, isError, isPlaceholderData, refetch } = useLeads(id, view);

  if (list === undefined) {
    return isError ? (
      <LoadErrorRetry message="We couldn't load your leads." onRetry={() => void refetch()} />
    ) : (
      <LeadsSkeleton />
    );
  }

  return (
    <LeadList
      list={list}
      onShow={show}
      organizationSlug={slug}
      updating={isPlaceholderData}
      view={view}
    />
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

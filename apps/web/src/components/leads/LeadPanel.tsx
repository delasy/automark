"use client";

import type { LeadHeadDto } from "@huglead/shared/dtos";
import { Drawer, Text } from "@huglead/ui";
import { useId } from "react";
import { useLead } from "../../hooks/useLead";
import { isMissing } from "../../lib/api-response";
import { LoadErrorRetry } from "../LoadErrorRetry";
import { LeadFacts } from "./LeadFacts";
import { LeadMessages } from "./LeadMessages";
import { LeadPanelHeader } from "./LeadPanelHeader";
import { LeadPanelSection } from "./LeadPanelSection";
import { LeadPanelSkeleton } from "./LeadPanelSkeleton";
import { LeadSignals } from "./LeadSignals";
import { LeadWhy } from "./LeadWhy";

interface LeadPanelProps {
  leadId: string;
  onClose: () => void;
  organizationId: string;
  summary: LeadHeadDto | undefined;
}

export function LeadPanel({ leadId, onClose, organizationId, summary }: Readonly<LeadPanelProps>) {
  const titleId = useId();
  const { data: lead, error, refetch } = useLead(organizationId, leadId);

  return (
    <Drawer labelledBy={titleId} onClose={onClose}>
      <LeadPanelHeader lead={lead ?? summary} onClose={onClose} titleId={titleId} />

      {lead === undefined || isMissing(error) ? (
        <LeadPanelPlaceholder error={error} onRetry={() => void refetch()} />
      ) : (
        <>
          <LeadWhy lead={lead} />
          <LeadMessages lead={lead} organizationId={organizationId} />
          <LeadSignals signals={lead.signals} />
          <LeadFacts lead={lead} />
        </>
      )}
    </Drawer>
  );
}

interface LeadPanelPlaceholderProps {
  error: Error | null;
  onRetry: () => void;
}

function LeadPanelPlaceholder({ error, onRetry }: Readonly<LeadPanelPlaceholderProps>) {
  if (error === null) {
    return <LeadPanelSkeleton />;
  }

  return (
    <LeadPanelSection>
      {isMissing(error) ? (
        <Text className="text-fg-soft">This lead is no longer here.</Text>
      ) : (
        <LoadErrorRetry message="We couldn't load this lead." onRetry={onRetry} />
      )}
    </LeadPanelSection>
  );
}

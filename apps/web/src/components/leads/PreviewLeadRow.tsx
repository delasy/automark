"use client";

import type { LeadDetailsDto, PreviewLeadDto } from "@huglead/shared/dtos";
import { Chip, Text } from "@huglead/ui";
import { useChangeLead } from "../../hooks/useChangeLead";
import { useKeepFocus } from "../../hooks/useKeepFocus";
import { canReject } from "../../lib/changed-leads";
import { signalLabel, UNKNOWN } from "../../lib/lead-labels";
import { previewLeadSubtitle } from "../../lib/lead-preview";
import { LeadStatusChip } from "./LeadStatusChip";
import { RejectButton } from "./RejectButton";
import { RejectionAnswer } from "./RejectionAnswer";

interface PreviewLeadRowProps {
  lead: PreviewLeadDto;
  onChanged: (lead: LeadDetailsDto) => void;
  organizationId: string;
}

export function PreviewLeadRow({ lead, onChanged, organizationId }: Readonly<PreviewLeadRowProps>) {
  const { id, industry, name, signal, status, whyNow } = lead;
  const { keepFocus, ref } = useKeepFocus<HTMLLIElement>();
  const changeLead = useChangeLead({ leadId: id, onChanged, organizationId });
  const label = signal === null ? null : signalLabel(signal);
  const reason = whyNow ?? label;
  const subtitle = previewLeadSubtitle(lead);

  return (
    <li className="flex flex-col gap-2 py-4 outline-none" ref={ref} tabIndex={-1}>
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <Text as="span" className="text-card/5.5 font-medium wrap-anywhere">
            {name ?? UNKNOWN}
          </Text>
          {subtitle === "" ? null : (
            <Text as="span" className="wrap-anywhere text-fg-muted">
              {subtitle}
            </Text>
          )}
        </div>
        {canReject(status) ? (
          <div className="-my-1.25 -mr-3 shrink-0">
            <RejectButton changeLead={changeLead} name={name} onRejected={keepFocus} />
          </div>
        ) : (
          <LeadStatusChip status={status} />
        )}
      </div>

      {reason === null ? null : <Text className="text-pretty wrap-anywhere">{reason}</Text>}

      {industry === null && (whyNow === null || label === null) ? null : (
        <div className="flex flex-wrap items-center gap-2">
          {industry === null ? null : (
            <Chip className="max-w-full shrink">
              <span className="truncate">{industry}</span>
            </Chip>
          )}
          {whyNow === null || label === null ? null : (
            <Text as="span" className="text-dense/4.75 text-fg-muted">
              {label}
            </Text>
          )}
        </div>
      )}

      {status === "rejected" ? (
        <RejectionAnswer changeLead={changeLead} lead={lead} onUndone={keepFocus} />
      ) : null}
    </li>
  );
}

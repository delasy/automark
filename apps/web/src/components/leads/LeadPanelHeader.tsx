import type { LeadHeadDto } from "@huglead/shared/dtos";
import { CloseButton, Heading, Text } from "@huglead/ui";
import { leadPosition } from "../../lib/lead-position";
import { HumanDate } from "../HumanDate";
import { LeadStatusChip } from "./LeadStatusChip";

interface LeadPanelHeaderProps {
  lead: LeadHeadDto | undefined;
  onClose: () => void;
  titleId: string;
}

export function LeadPanelHeader({ lead, onClose, titleId }: Readonly<LeadPanelHeaderProps>) {
  const position = lead === undefined ? null : leadPosition(lead);

  return (
    <header className="flex items-start gap-3 px-4 pt-4.5 pb-5 sm:px-5">
      <div className="min-w-0 flex-1">
        <Heading className="text-lead/6 wrap-anywhere" id={titleId} level={2}>
          {lead?.name ?? "Lead"}
        </Heading>

        {lead === undefined ? null : (
          <>
            {position === null ? null : (
              <Text className="mt-0.5 wrap-anywhere text-fg-soft">{position}</Text>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-dense/4.75 text-fg-muted">
              <LeadStatusChip lead={lead} />
              <span className="tabular-nums">Score {lead.score}</span>
              <span>
                Found <HumanDate format="past" hintPrefix="Found" value={lead.foundAt} />
              </span>
            </div>
          </>
        )}
      </div>
      <CloseButton className="-mt-0.5 -mr-1.5" onClick={onClose} />
    </header>
  );
}

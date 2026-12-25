"use client";

import type { LeadDetailsDto } from "@huglead/shared/dtos";
import { cn } from "@huglead/ui";
import type { ChangeLead } from "../../hooks/useChangeLead";
import { useKeepFocus } from "../../hooks/useKeepFocus";
import { canReject } from "../../lib/changed-leads";
import { RejectButton } from "./RejectButton";
import { RejectionAnswer } from "./RejectionAnswer";

interface LeadDecisionProps {
  changeLead: ChangeLead;
  lead: LeadDetailsDto;
}

export function LeadDecision({ changeLead, lead }: Readonly<LeadDecisionProps>) {
  const { name, status } = lead;
  const { keepFocus, ref } = useKeepFocus<HTMLElement>();

  if (status !== "rejected" && !canReject(status)) {
    return null;
  }

  return (
    <footer
      className={cn(
        "sticky bottom-0 z-10 mt-auto border-t border-border bg-bg-dialog px-4 pt-3 outline-none",
        "pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5",
      )}
      ref={ref}
      tabIndex={-1}
    >
      {status === "rejected" ? (
        <RejectionAnswer changeLead={changeLead} lead={lead} onUndone={keepFocus} />
      ) : (
        <div className="-mr-3.5 flex justify-end">
          <RejectButton changeLead={changeLead} name={name} onRejected={keepFocus} size="md" />
        </div>
      )}
    </footer>
  );
}

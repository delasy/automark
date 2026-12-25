"use client";

import type { LeadSummaryDto } from "@huglead/shared/dtos";
import { Chip, cn, Link } from "@huglead/ui";
import { signalLabel, UNKNOWN } from "../../lib/lead-labels";
import { HumanDateText } from "../HumanDate";
import {
  LEAD_COMPANY_CLASS,
  LEAD_CONTACT_CLASS,
  LEAD_FOUND_CLASS,
  LEAD_REASON_CLASS,
  LEAD_ROW_CLASS,
  LEAD_SCORE_CLASS,
} from "./lead-list-styles";
import { LeadStatusChip } from "./LeadStatusChip";
import { MaybeUnknown } from "./MaybeUnknown";

interface LeadRowProps {
  href: string;
  lead: LeadSummaryDto;
  onOpen: (leadId: string) => void;
}

function LeadReason({ signal, signalCount, whyNow }: Readonly<LeadSummaryDto>) {
  const label = signal === null ? null : signalLabel(signal);

  return (
    <div className={LEAD_REASON_CLASS}>
      <span className="line-clamp-2 text-sm/5 wrap-anywhere text-fg md:line-clamp-1">
        {whyNow ?? label ?? UNKNOWN}
      </span>

      <span className="flex min-w-0 items-center gap-1.5 text-dense/4.75 text-fg-muted">
        {whyNow === null || label === null ? null : <span className="truncate">{label}</span>}
        {signalCount > 1 ? (
          <Chip>
            +{signalCount - 1}
            <span className="sr-only"> more signals</span>
          </Chip>
        ) : null}
      </span>
    </div>
  );
}

export function LeadRow({ href, lead, onOpen }: Readonly<LeadRowProps>) {
  const { company, foundAt, id, name, role, score, status } = lead;

  return (
    <li className={cn(LEAD_ROW_CLASS, "transition-colors duration-150 hover:bg-bg-elevated")}>
      <div className={LEAD_CONTACT_CLASS}>
        <Link
          className={cn(
            "truncate text-row/5.25 font-medium text-fg outline-none hover:no-underline md:text-sm/5",
            "after:absolute after:inset-0 focus-visible:after:outline-2",
            "focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent",
          )}
          href={href}
          onNavigate={(event) => {
            event.preventDefault();
            onOpen(id);
          }}
          prefetch={false}
          scroll={false}
        >
          {name ?? UNKNOWN}
        </Link>
        <MaybeUnknown className="truncate text-dense/4.75 text-fg-muted" value={role} />
      </div>

      <div className={LEAD_COMPANY_CLASS}>
        <MaybeUnknown className="truncate" value={company} />
      </div>

      <LeadReason {...lead} />

      <div className={LEAD_SCORE_CLASS}>
        <span className="md:sr-only">Score </span>
        {score}
      </div>

      <div className="flex justify-end md:justify-start">
        <LeadStatusChip status={status} />
      </div>

      <div className={LEAD_FOUND_CLASS}>
        <HumanDateText format="short" value={foundAt} />
      </div>
    </li>
  );
}

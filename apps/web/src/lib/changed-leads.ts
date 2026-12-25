import type { LeadHeadDto, LeadStatus, LeadSummaryDto, RejectionCode } from "@huglead/shared/dtos";

export interface ChangedLead {
  changedAt: number;
  index: number;
  lead: LeadSummaryDto;
}

export const rejectionLabels: Record<RejectionCode, string> = {
  wrong_role: "Not the right role",
  wrong_industry: "Wrong industry",
  wrong_location: "Not a good location",
};

const NOT_REJECTABLE: ReadonlySet<LeadStatus> = new Set(["hidden", "rejected", "won"]);

export function canReject(status: LeadStatus): boolean {
  return !NOT_REJECTABLE.has(status);
}

export function addChangedLead(
  changed: readonly ChangedLead[],
  shown: readonly LeadSummaryDto[],
  { id, rejectionCode, status }: LeadHeadDto,
  changedAt: number,
): ChangedLead[] {
  const others = changed.filter(({ lead }) => lead.id !== id);
  const index = shown.findIndex((lead) => lead.id === id);
  const lead = shown[index];

  return lead === undefined
    ? others
    : [...others, { changedAt, index, lead: { ...lead, rejectionCode, status } }];
}

export function withChangedLeads(
  leads: readonly LeadSummaryDto[],
  changed: readonly ChangedLead[],
  fetchedAt: number,
): LeadSummaryDto[] {
  const newer = new Map(
    changed.flatMap(({ changedAt, lead }) => (changedAt > fetchedAt ? [[lead.id, lead]] : [])),
  );
  const listed = new Set(leads.map(({ id }) => id));
  const kept = changed
    .filter(
      ({ lead }) => !listed.has(lead.id) && (lead.status === "rejected" || newer.has(lead.id)),
    )
    .toSorted((left, right) => left.index - right.index);
  const shown = leads.map((lead) => newer.get(lead.id) ?? lead);

  for (const { index, lead } of kept) {
    shown.splice(index, 0, lead);
  }

  return shown;
}

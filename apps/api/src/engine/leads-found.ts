import { foundLeadStatuses, type LeadStatus } from "@huglead/db";

export function leadsFound(counts: Record<LeadStatus, number>): number {
  return foundLeadStatuses.reduce((total, status) => total + counts[status], 0);
}

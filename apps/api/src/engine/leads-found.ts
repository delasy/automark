import type { LeadStatus } from "@huglead/db";

export function leadsFound(counts: Record<LeadStatus, number>): number {
  const all = Object.values(counts).reduce((total, count) => total + count, 0);
  return all - counts.rejected;
}

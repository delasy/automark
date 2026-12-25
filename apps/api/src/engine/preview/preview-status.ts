import type { GradeCounts, HiddenLead } from "@huglead/db";
import type { LeadPreviewDto } from "@huglead/shared/dtos";
import { previewConstants } from "./constants.js";

export interface PreviewLeadProgress {
  listedAt: Date;
  isLookedUp: boolean;
}

export interface PreviewProgress {
  grades: GradeCounts;
  isPlanning: boolean;
  leads: readonly PreviewLeadProgress[];
  now: Date;
  searches: { done: number; total: number };
  startedAt: Date;
}

const { finishGradingMs, leadGoal, lookUpLeadMs, searchMs } = previewConstants;

interface FoundLead {
  createdAt: Date;
  id: string;
}

function isFoundBefore(one: FoundLead, other: FoundLead): boolean {
  const apart = one.createdAt.getTime() - other.createdAt.getTime();
  return apart < 0 || (apart === 0 && one.id < other.id);
}

export function listedAtOf(lead: FoundLead, place: number, hidden: readonly HiddenLead[]): Date {
  const hiddenAt = hidden
    .filter((other) => isFoundBefore(other, lead))
    .map(({ statusChangedAt }) => statusChangedAt)
    .toSorted((a, b) => a.getTime() - b.getTime());
  const madeRoomAt = hiddenAt[place + hiddenAt.length - leadGoal];

  return madeRoomAt !== undefined && madeRoomAt > lead.createdAt ? madeRoomAt : lead.createdAt;
}

export function isBeingLookedUp({ listedAt, isLookedUp }: PreviewLeadProgress, now: Date): boolean {
  return !isLookedUp && now.getTime() - listedAt.getTime() < lookUpLeadMs;
}

function isFindingLeads({
  grades,
  isPlanning,
  leads,
  now,
  searches,
  startedAt,
}: PreviewProgress): boolean {
  const elapsedMs = now.getTime() - startedAt.getTime();
  const isSearching = isPlanning || searches.done < searches.total;
  const isGrading = grades.graded < grades.found || grades.withoutLead > 0;

  return (
    leads.length < leadGoal &&
    ((isSearching && elapsedMs < searchMs) || (isGrading && elapsedMs < searchMs + finishGradingMs))
  );
}

export function previewStatusOf(progress: PreviewProgress): LeadPreviewDto["status"] {
  const { leads, now, searches } = progress;

  if (isFindingLeads(progress) || leads.some((lead) => isBeingLookedUp(lead, now))) {
    return "searching";
  }

  return leads.length === 0 && searches.done === 0 ? "failed" : "done";
}

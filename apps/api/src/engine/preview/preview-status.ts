import type { GradeCounts } from "@huglead/db";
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

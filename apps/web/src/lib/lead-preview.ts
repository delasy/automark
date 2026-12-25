import type { LeadHeadDto, LeadPreviewDto, PreviewLeadDto } from "@huglead/shared/dtos";
import { sourceNameList } from "./lead-labels";
import type { ProgressLine, ProgressLineState } from "./progress-line";

export type PreviewOutcome = "failed" | "found" | "none" | "searching";

function progressOf(done: number, total: number): string | undefined {
  return total === 0 ? undefined : `${String(done)} of ${String(total)}`;
}

export function previewOutcomeOf(preview: LeadPreviewDto | null): PreviewOutcome {
  if (preview === null || preview.status === "failed") {
    return "failed";
  }

  if (preview.status === "searching") {
    return "searching";
  }

  return preview.leads.length === 0 ? "none" : "found";
}

export function previewLines({
  posts,
  searches: { done, planning, sources, total },
}: Pick<LeadPreviewDto, "posts" | "searches">): ProgressLine[] {
  const isSearching = planning || done < total;
  const isReading = isSearching || posts.read < posts.found;
  const stateOf = (hasStarted: boolean, isRunning: boolean): ProgressLineState => {
    if (!hasStarted) {
      return "waiting";
    }

    return isRunning ? "active" : "done";
  };

  return [
    { label: "Choosing where to search", state: stateOf(true, planning) },
    {
      detail: progressOf(done, total),
      label: sources.length === 0 ? "Searching for posts" : `Searching ${sourceNameList(sources)}`,
      state: stateOf(!planning, isSearching),
    },
    {
      detail: progressOf(posts.read, posts.found),
      label: "Reading posts",
      state: stateOf(posts.found > 0 || !isSearching, isReading),
    },
    { label: "Checking who fits", state: stateOf(posts.read > 0 || !isReading, true) },
  ];
}

export function previewLeadSubtitle({
  company,
  location,
  role,
}: Pick<PreviewLeadDto, "company" | "location" | "role">): string {
  const work = role !== null && company !== null ? `${role} at ${company}` : (role ?? company);
  return [work, location].filter((part) => part !== null).join(" \u00b7 ");
}

export function withDecision(
  preview: LeadPreviewDto,
  { id, rejectionCode, status }: LeadHeadDto,
): LeadPreviewDto {
  return {
    ...preview,
    leads: preview.leads.map((lead) =>
      lead.id === id ? { ...lead, rejectionCode, status } : lead,
    ),
  };
}

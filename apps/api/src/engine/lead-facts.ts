import type { LeadWithContext, SignalGradeWithSignal } from "@huglead/db";
import { parseWebUrl } from "./web-url.js";

export function profileUrlOf({
  person,
  personKey,
}: Pick<LeadWithContext, "person" | "personKey">): string | null {
  return person?.profileUrl ?? (parseWebUrl(personKey) === null ? null : personKey);
}

export function topGradeOf(
  { topSignalId }: Pick<LeadWithContext, "topSignalId">,
  grades: readonly SignalGradeWithSignal[],
): SignalGradeWithSignal | undefined {
  return grades.find(({ signalId }) => signalId === topSignalId);
}

export function whyNowOf(
  lead: Pick<LeadWithContext, "topSignalId">,
  grades: readonly SignalGradeWithSignal[],
): string | null {
  const reasons = [topGradeOf(lead, grades), ...grades].map((grade) => grade?.whyNow);
  return reasons.find(Boolean) ?? null;
}

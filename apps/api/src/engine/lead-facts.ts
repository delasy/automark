import {
  type Company,
  type LeadWithContext,
  type Person,
  type Signal,
  type SignalGradeWithSignal,
} from "@huglead/db";
import { leadChannels } from "./drafting/channels.js";
import { knownCompanyOf } from "./enrichment/company.js";
import { sourceNames } from "./source-names.js";
import { cleanUntrustedField } from "./untrusted-text.js";
import { parseWebUrl } from "./web-url.js";

export interface TitledLead {
  person: Pick<Person, "company" | "companyId" | "name"> | null;
  personKey: string;
  topSignal: Pick<
    Signal,
    | "authorHandle"
    | "authorHeadline"
    | "authorName"
    | "companyDomain"
    | "companyName"
    | "kind"
    | "parentUrl"
    | "source"
    | "url"
  > | null;
}

function placeOf(signal: TitledLead["topSignal"]): string {
  if (signal === null) {
    return "Unnamed lead";
  }

  const page = signal.source === "web" ? parseWebUrl(signal.url) : null;
  return page === null
    ? `Someone on ${sourceNames[signal.source]}`
    : `Page on ${page.hostname.replace(/^www\./, "")}`;
}

export function leadCompanyOf(
  lead: Omit<TitledLead, "person"> & { person: Pick<Person, "company" | "companyId"> | null },
  company: Pick<Company, "name"> | undefined,
): string | null {
  const { domain, name } = knownCompanyOf(lead);
  return cleanUntrustedField(name ?? company?.name ?? domain);
}

export function leadTitleOf(lead: TitledLead, company: Pick<Company, "name"> | undefined): string {
  const { person, topSignal } = lead;
  const names = [person?.name, topSignal?.authorName, topSignal?.authorHandle];

  return (
    names.map(cleanUntrustedField).find((name) => name !== null) ??
    leadCompanyOf(lead, company) ??
    placeOf(topSignal)
  );
}

export function lacksContact(lead: LeadWithContext): boolean {
  return leadChannels(lead).every(({ sendTo }) => sendTo === null);
}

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

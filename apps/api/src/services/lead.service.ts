import {
  type Company,
  foundLeadStatuses,
  type LeadStatus,
  LeadStatus as leadStatuses,
  type LeadWithContext,
  type MessageChannel,
  MessageChannel as messageChannels,
  type Product,
  type RejectionCode,
  repositories,
  type Signal,
  type SignalGradeWithSignal,
} from "@huglead/db";
import { errors, httpStatus } from "@huglead/shared/constants";
import type {
  LeadActivity,
  LeadDetailsDto,
  LeadHeadDto,
  LeadListDto,
  LeadMessageDto,
  LeadSignalDto,
  LeadSummaryDto,
} from "@huglead/shared/dtos";
import { HTTPException } from "hono/http-exception";
import { companiesOf, knownCompanyOf } from "../engine/enrichment/company.js";
import { messagesOf, profileUrlOf, topGradeOf, whyNowOf } from "../engine/lead-facts.js";
import { leadsFound } from "../engine/leads-found.js";
import { recordOutcome, rejectLead, undoOutcome } from "../engine/outcomes.js";
import { needsDescription } from "../engine/profile/build-stalled.js";
import { areFirstSearchesRunning } from "../engine/profile/searches.js";
import { cleanUntrustedField, cleanUntrustedText } from "../engine/untrusted-text.js";
import { parseWebUrl } from "../engine/web-url.js";

const PAGE_SIZE = 25;
const SIGNAL_TEXT_MAX_LENGTH = 2000;

export interface DecidableLead {
  isPreview: boolean;
  leadId: string;
  organizationId: string;
}

interface LeadListInput {
  organizationId: string;
  page: number;
  status: LeadStatus | null;
}

function activityOf(product: Product | null, searching: boolean): LeadActivity {
  if (product === null) {
    return "not_described";
  }

  if (needsDescription(product)) {
    return "needs_description";
  }

  if (product.status === "paused") {
    return "paused";
  }

  if (product.status === "building") {
    return "reading_website";
  }

  return searching ? "searching" : "watching";
}

function toLeadHead(
  lead: LeadWithContext,
  grades: readonly SignalGradeWithSignal[],
  company: Company | undefined,
): LeadHeadDto {
  const { person, topSignal } = lead;
  const known = knownCompanyOf(lead);

  return {
    id: lead.id,
    status: lead.status,
    score: lead.topScore,
    foundAt: lead.createdAt.toISOString(),
    name: cleanUntrustedField(person?.name ?? topSignal?.authorName ?? topSignal?.authorHandle),
    role: cleanUntrustedField(person?.role ?? topSignal?.authorHeadline),
    company: cleanUntrustedField(known.name ?? company?.name ?? known.domain),
    whyNow: whyNowOf(lead, grades),
    rejectionCode: lead.rejectionCode,
  };
}

export function toLeadSummary(
  lead: LeadWithContext,
  grades: readonly SignalGradeWithSignal[],
  company: Company | undefined,
): LeadSummaryDto {
  const { topSignal } = lead;

  return {
    ...toLeadHead(lead, grades, company),
    signal:
      topSignal === null
        ? null
        : {
            kind: topGradeOf(lead, grades)?.kind ?? topSignal.kind,
            source: topSignal.source,
          },
    signalCount: grades.length,
  };
}

function webHref(url: string | null): string | null {
  return parseWebUrl(url ?? "")?.href ?? null;
}

function toLeadSignal(
  { id, kind, postedAt, source, text, url }: Signal,
  grade?: SignalGradeWithSignal,
): LeadSignalDto {
  return {
    id,
    kind: grade?.kind ?? kind,
    source,
    postedAt: postedAt.toISOString(),
    text: cleanUntrustedText(text, SIGNAL_TEXT_MAX_LENGTH) || null,
    url: webHref(url),
    whyNow: grade?.whyNow ?? null,
  };
}

function signalsOf(
  { topSignal }: LeadWithContext,
  grades: readonly SignalGradeWithSignal[],
): LeadSignalDto[] {
  const signals = grades.map((grade) => toLeadSignal(grade.signal, grade));

  return signals.length === 0 && topSignal !== null
    ? [toLeadSignal(topSignal)]
    : signals.toSorted((left, right) => right.postedAt.localeCompare(left.postedAt));
}

function toLeadMessages(lead: LeadWithContext): LeadMessageDto[] {
  const { sentChannel, sentText } = lead;
  const messages = messagesOf(lead).flatMap(({ channel, sendTo: address, subject, text }) => {
    const sent = channel === sentChannel;
    const isEmail = channel === messageChannels.email;
    const sendTo = isEmail ? address : webHref(address);

    return sent || sendTo !== null || channel === messageChannels.direct
      ? [{ channel, sendTo, sent, subject, text: (sent ? sentText : null) ?? text }]
      : [];
  });

  return sentChannel === null || sentText === null || messages.some(({ sent }) => sent)
    ? messages
    : [
        { channel: sentChannel, sendTo: null, sent: true, subject: null, text: sentText },
        ...messages,
      ];
}

function toLeadDetails(
  lead: LeadWithContext,
  grades: readonly SignalGradeWithSignal[],
  company: Company | undefined,
): LeadDetailsDto {
  return {
    ...toLeadHead(lead, grades, company),
    companyIndustry: cleanUntrustedField(company?.industry),
    companyLocation: cleanUntrustedField(company?.location ?? company?.country),
    companySize: cleanUntrustedField(company?.size),
    companyWebsite: company?.domain ?? knownCompanyOf(lead).domain,
    location: cleanUntrustedField(lead.person?.location),
    messages: toLeadMessages(lead),
    profileUrl: profileUrlOf(lead),
    signals: signalsOf(lead, grades),
  };
}

function withoutContact(lead: LeadDetailsDto): LeadDetailsDto {
  return { ...lead, companyWebsite: null, messages: [], profileUrl: null, signals: [] };
}

export class LeadService {
  public async find(organizationId: string, leadId: string): Promise<LeadDetailsDto> {
    const lead = await repositories.lead.findByIdAndOrganizationId(leadId, organizationId);

    if (lead === null) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    const [grades, companies] = await Promise.all([
      repositories.signalGrade.listByLeadIds([lead.id]),
      companiesOf([lead]),
    ]);

    return toLeadDetails(lead, grades, companies.get(lead.id));
  }

  public async markSent(
    organizationId: string,
    leadId: string,
    channel: MessageChannel,
  ): Promise<LeadDetailsDto> {
    const lead = await this.find(organizationId, leadId);

    if (lead.status !== leadStatuses.ready) {
      return lead;
    }

    await recordOutcome(organizationId, { channel, leadId, outcome: "contacted" });
    return this.find(organizationId, leadId);
  }

  public async reject(
    { isPreview, leadId, organizationId }: DecidableLead,
    reason: RejectionCode | null,
  ): Promise<LeadDetailsDto> {
    await rejectLead(organizationId, leadId, reason);
    const lead = await this.find(organizationId, leadId);

    return isPreview ? withoutContact(lead) : lead;
  }

  public async undoRejection({
    isPreview,
    leadId,
    organizationId,
  }: DecidableLead): Promise<LeadDetailsDto> {
    await undoOutcome(organizationId, leadId, "rejected", { continuesWork: !isPreview });
    const lead = await this.find(organizationId, leadId);

    return isPreview ? withoutContact(lead) : lead;
  }

  public async undoSent(organizationId: string, leadId: string): Promise<LeadDetailsDto> {
    await undoOutcome(organizationId, leadId, "contacted");
    return this.find(organizationId, leadId);
  }

  public async countWaiting(organizationId: string): Promise<number> {
    const counts = await repositories.lead.countByStatus(organizationId);
    return counts.new + counts.ready;
  }

  public async list({ organizationId, page, status }: LeadListInput): Promise<LeadListDto> {
    const [product, counts, searching] = await Promise.all([
      repositories.product.findByOrganizationId(organizationId),
      repositories.lead.countByStatus(organizationId),
      areFirstSearchesRunning(organizationId),
    ]);
    const total = status === null ? leadsFound(counts) : counts[status];
    const shownPage = Math.min(page, Math.max(1, Math.ceil(total / PAGE_SIZE)));
    const leads = await repositories.lead.list({
      limit: PAGE_SIZE,
      organizationId,
      skip: (shownPage - 1) * PAGE_SIZE,
      statuses: status === null ? foundLeadStatuses : [status],
    });
    const [grades, companies] = await Promise.all([
      repositories.signalGrade.listByLeadIds(leads.map(({ id }) => id)),
      companiesOf(leads),
    ]);
    const gradesOf = Map.groupBy(grades, ({ leadId }) => leadId);

    return {
      activity: activityOf(product, searching),
      counts,
      leads: leads.map((lead) =>
        toLeadSummary(lead, gradesOf.get(lead.id) ?? [], companies.get(lead.id)),
      ),
      page: shownPage,
      pageSize: PAGE_SIZE,
      total,
    };
  }
}

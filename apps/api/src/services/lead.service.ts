import {
  type Company,
  foundLeadStatuses,
  type LeadStatus,
  LeadStatus as leadStatuses,
  type LeadWithContext,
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
  MarkLeadSentBody,
} from "@huglead/shared/dtos";
import { HTTPException } from "hono/http-exception";
import { type OwnTemplate, ownTemplateOf } from "../engine/drafting/own-template.js";
import { companiesOf, knownCompanyOf } from "../engine/enrichment/company.js";
import {
  lacksContact,
  leadCompanyOf,
  leadTitleOf,
  profileUrlOf,
  topGradeOf,
  whyNowOf,
} from "../engine/lead-facts.js";
import { type MessagesInUse, messagesInUse } from "../engine/lead-messages.js";
import { leadsFound } from "../engine/leads-found.js";
import { recordOutcome, rejectLead, undoOutcome } from "../engine/outcomes.js";
import { setupIssueOf } from "../engine/preview/setup-failure.js";
import { areFirstSearchesRunning } from "../engine/profile/searches.js";
import { shownSignalText } from "../engine/sources/engagement.js";
import { cleanUntrustedField } from "../engine/untrusted-text.js";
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

  if (product.status === "needs_description") {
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
  return {
    id: lead.id,
    status: lead.status,
    score: lead.topScore,
    foundAt: lead.createdAt.toISOString(),
    name: leadTitleOf(lead, company),
    role: cleanUntrustedField(lead.person?.role ?? lead.topSignal?.authorHeadline),
    company: leadCompanyOf(lead, company),
    lacksContact: lacksContact(lead),
    whyNow: whyNowOf(lead, grades),
    rejectionCode: lead.rejectionCode,
  };
}

export function toLeadSummary(
  lead: LeadWithContext,
  grades: readonly SignalGradeWithSignal[],
  company: Company | undefined,
  template: OwnTemplate | null = null,
): LeadSummaryDto {
  const { topSignal } = lead;

  return {
    ...toLeadHead(lead, grades, company),
    lacksMessage:
      lead.status === leadStatuses.ready &&
      messagesInUse(lead, company, template).messages.length === 0,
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

function toLeadSignal(signal: Signal, grade?: SignalGradeWithSignal): LeadSignalDto {
  const { id, kind, postedAt, source, url } = signal;

  return {
    id,
    kind: grade?.kind ?? kind,
    source,
    postedAt: postedAt.toISOString(),
    text: shownSignalText(signal, SIGNAL_TEXT_MAX_LENGTH) || null,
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

export function toLeadMessages(
  { sentChannel, sentText }: Pick<LeadWithContext, "sentChannel" | "sentText">,
  inUse: MessagesInUse,
): LeadMessageDto[] {
  const messages = inUse.messages.flatMap(({ channel, sendTo: address, subject, text }) => {
    const sent = sentText !== null && channel === sentChannel;
    const isEmail = channel === messageChannels.email;
    const sendTo = isEmail ? address : webHref(address);
    const shownText = sent ? sentText : text;

    return sent || sendTo !== null || channel === messageChannels.direct
      ? [{ channel, sendTo, sent, subject: shownText === text ? subject : null, text: shownText }]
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
  template: OwnTemplate | null,
): LeadDetailsDto {
  const inUse = messagesInUse(lead, company, template);

  return {
    ...toLeadHead(lead, grades, company),
    companyIndustry: cleanUntrustedField(company?.industry),
    companyLocation: cleanUntrustedField(company?.location ?? company?.country),
    companySize: cleanUntrustedField(company?.size),
    companyWebsite: company?.domain ?? knownCompanyOf(lead).domain,
    location: cleanUntrustedField(lead.person?.location),
    messages: toLeadMessages(lead, inUse),
    profileUrl: profileUrlOf(lead),
    signals: signalsOf(lead, grades),
    templateIssue: inUse.issue,
  };
}

function withoutContact(lead: LeadDetailsDto): LeadDetailsDto {
  return {
    ...lead,
    companyWebsite: null,
    messages: [],
    profileUrl: null,
    signals: [],
    templateIssue: null,
  };
}

async function organizationTemplate(organizationId: string): Promise<OwnTemplate | null> {
  return ownTemplateOf(await repositories.product.findByOrganizationId(organizationId));
}

export class LeadService {
  public async find(organizationId: string, leadId: string): Promise<LeadDetailsDto> {
    const lead = await repositories.lead.findByIdAndOrganizationId(leadId, organizationId);

    if (lead === null) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    const [grades, companies, template] = await Promise.all([
      repositories.signalGrade.listByLeadIds([lead.id]),
      companiesOf([lead]),
      organizationTemplate(organizationId),
    ]);

    return toLeadDetails(lead, grades, companies.get(lead.id), template);
  }

  public async markSent(
    organizationId: string,
    leadId: string,
    { channel, text }: MarkLeadSentBody,
  ): Promise<LeadDetailsDto> {
    const lead = await this.find(organizationId, leadId);

    if (lead.status !== leadStatuses.ready) {
      return lead;
    }

    await recordOutcome(organizationId, {
      channel,
      leadId,
      outcome: "contacted",
      sentText: text,
    });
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
    const [grades, companies, template, setupIssue] = await Promise.all([
      repositories.signalGrade.listByLeadIds(leads.map(({ id }) => id)),
      companiesOf(leads),
      ownTemplateOf(product),
      product === null ? null : setupIssueOf(product),
    ]);
    const gradesOf = Map.groupBy(grades, ({ leadId }) => leadId);

    return {
      activity: activityOf(product, searching),
      setupIssue,
      counts,
      leads: leads.map((lead) =>
        toLeadSummary(lead, gradesOf.get(lead.id) ?? [], companies.get(lead.id), template),
      ),
      page: shownPage,
      pageSize: PAGE_SIZE,
      total,
    };
  }
}

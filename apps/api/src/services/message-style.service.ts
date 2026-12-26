import {
  type Company,
  type FixedTemplate,
  isOnboarding,
  MessageMode,
  type Product,
  repositories,
  type UnsentLead,
} from "@huglead/db";
import { errors, httpStatus, type TemplateVariable } from "@huglead/shared/constants";
import type { MessagePreviewDto, MessageStyleDto, PreviewChoiceDto } from "@huglead/shared/dtos";
import { templateVariablesIn } from "@huglead/shared/utils";
import type { PreviewMessageTemplateBody, SaveMessageStyleBody } from "@huglead/shared/validators";
import { HTTPException } from "hono/http-exception";
import { draftingConstants } from "../engine/drafting/constants.js";
import { owesMessage, queueOwedMessages } from "../engine/drafting/owed-messages.js";
import {
  type OwnTemplate,
  savedTemplateSubject,
  savedTemplateText,
  senderNameOf,
  usesOwnTemplate,
} from "../engine/drafting/own-template.js";
import { templateMessagesOf } from "../engine/drafting/template-messages.js";
import {
  plainValue,
  type TemplateValues,
  templateValuesOf,
} from "../engine/drafting/template-values.js";
import { companiesOf } from "../engine/enrichment/company.js";
import { leadTitleOf } from "../engine/lead-facts.js";
import { messagesInUse } from "../engine/lead-messages.js";
import { createTemplates } from "../engine/profile/message-templates.js";
import { toLeadMessages } from "./lead.service.js";

type MessagePreview = NonNullable<MessagePreviewDto["lead"]>;

interface WrittenLead {
  choice: PreviewChoiceDto;
  issue: MessagePreview["templateIssue"];
}

const { checkedLeads } = draftingConstants;
const CHOICES_SHOWN = 50;

async function productOf(organizationId: string): Promise<Product> {
  const product = await repositories.product.findByOrganizationId(organizationId);

  if (product === null) {
    throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
  }

  return product;
}

function knownCounts(leads: readonly TemplateValues[]): MessageStyleDto["knownFor"] {
  const count = (variable: TemplateVariable): number =>
    leads.filter((values) => values[variable] !== null).length;

  return {
    first_name: count("first_name"),
    last_name: count("last_name"),
    company: count("company"),
    job_title: count("job_title"),
    sender_name: count("sender_name"),
  };
}

function toChoice(
  lead: UnsentLead,
  company: Company | undefined,
  isReached: boolean,
): PreviewChoiceDto {
  return {
    id: lead.id,
    isReached,
    name: leadTitleOf(lead, company),
    source: lead.topSignal?.source ?? null,
  };
}

function shownChoices(
  choices: readonly PreviewChoiceDto[],
  leadId: string | null,
): PreviewChoiceDto[] {
  const reachedFirst = choices.toSorted(
    (left, right) => Number(right.isReached) - Number(left.isReached),
  );
  const shown = reachedFirst.slice(0, CHOICES_SHOWN);
  const chosen = reachedFirst.slice(CHOICES_SHOWN).filter(({ id }) => id === leadId);

  return [...chosen, ...shown];
}

async function previewLead(
  organizationId: string,
  leadId: string,
  template: OwnTemplate,
): Promise<MessagePreview> {
  const lead = await repositories.lead.findByIdAndOrganizationId(leadId, organizationId);

  if (lead === null) {
    throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
  }

  const companies = await companiesOf([lead]);
  const inUse = messagesInUse(lead, companies.get(lead.id), template);

  return {
    id: lead.id,
    isDisclosureAdded: inUse.isDisclosureAdded,
    messages: toLeadMessages(lead, inUse),
    templateIssue: inUse.issue,
  };
}

export class MessageStyleService {
  public async find(organizationId: string): Promise<MessageStyleDto> {
    const product = await productOf(organizationId);
    const [leads, templates, senderName, counts] = await Promise.all([
      repositories.lead.listUnsent({ limit: checkedLeads, productId: product.id }),
      repositories.messageTemplate.listByProductId(product.id),
      senderNameOf(organizationId),
      repositories.lead.countByStatus(organizationId),
    ]);
    const companies = await companiesOf(leads);
    const values = leads.map((lead) => templateValuesOf(lead, companies.get(lead.id), senderName));

    return {
      mode: usesOwnTemplate(product, templates) ? MessageMode.template : MessageMode.ai,
      subject: savedTemplateSubject(templates),
      text: savedTemplateText(templates),
      senderName: plainValue(senderName),
      checkedLeads: leads.length,
      knownFor: knownCounts(values),
      unsentLeads: counts.ready,
      unwrittenLeads: leads.filter((lead) => owesMessage(lead, templates)).length,
    };
  }

  public async preview(
    organizationId: string,
    { leadId, subject, text }: PreviewMessageTemplateBody,
  ): Promise<MessagePreviewDto> {
    const product = await productOf(organizationId);
    const [leads, senderName] = await Promise.all([
      repositories.lead.listUnsent({ limit: checkedLeads, productId: product.id }),
      senderNameOf(organizationId),
    ]);
    const companies = await companiesOf(leads);
    const template: OwnTemplate = { product, senderName, subject, text };
    const written = leads.map((lead): WrittenLead => {
      const company = companies.get(lead.id);
      const { issue, messages } = templateMessagesOf(lead, company, template);
      return { choice: toChoice(lead, company, messages.length > 0), issue };
    });
    const choices = shownChoices(
      written.map(({ choice }) => choice),
      leadId,
    );
    const shownId = leadId ?? choices[0]?.id;
    const unreached = written.filter(({ choice }) => !choice.isReached);
    const missing = templateVariablesIn(text)
      .map((variable) => ({
        leads: unreached.filter(({ issue }) => issue?.missing.includes(variable)).length,
        variable,
      }))
      .filter(({ leads: count }) => count > 0);

    return {
      checkedLeads: leads.length,
      reachedLeads: written.length - unreached.length,
      tooLongLeads: unreached.filter(({ issue }) => issue?.missing.length === 0).length,
      missing,
      choices,
      lead: shownId === undefined ? null : await previewLead(organizationId, shownId, template),
    };
  }

  public async save(organizationId: string, style: SaveMessageStyleBody): Promise<MessageStyleDto> {
    const product = await productOf(organizationId);

    if (product.status === "building" && isOnboarding(product)) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.PRODUCT_BUILDING });
    }

    if (style.mode === MessageMode.template) {
      await this.saveTemplate(product, { fixedSubject: style.subject, fixedText: style.text });
    }

    const isSwitched = await repositories.product.saveMessageMode(product.id, style.mode);

    if (isSwitched && style.mode === MessageMode.ai) {
      await queueOwedMessages(product);
    }

    return this.find(organizationId);
  }

  private async saveTemplate(product: Product, template: FixedTemplate): Promise<void> {
    if (!(await repositories.messageTemplate.saveFixedText(product.id, template))) {
      await createTemplates(product);
      await repositories.messageTemplate.saveFixedText(product.id, template);
    }
  }
}

import {
  type Company,
  LeadStatus,
  type LeadWithContext,
  type Product,
  type ProductQueryWithQuery,
  repositories,
  type SignalGradeWithSignal,
} from "@huglead/db";
import { isPlanningPreview, type LeadPreviewDto, type PreviewLeadDto } from "@huglead/shared/dtos";
import { engineConstants } from "../engine/constants.js";
import { companiesOf, knownCompanyOf, namedEmployerOf } from "../engine/enrichment/company.js";
import { hasProfileToFind } from "../engine/enrichment/lead-profile.js";
import { previewConstants, previewStartOf } from "../engine/preview/constants.js";
import {
  isBeingLookedUp,
  listedAtOf,
  type PreviewLeadProgress,
  previewStatusOf,
} from "../engine/preview/preview-status.js";
import { liveOf } from "../engine/profile/searches.js";
import { signalSources } from "../engine/sources/registry.js";
import { isMismatch } from "../engine/targeting/mismatch.js";
import { hasTargets } from "../engine/targeting/targets.js";
import { cleanUntrustedField } from "../engine/untrusted-text.js";
import { toLeadSummary } from "./lead.service.js";
import { OrganizationAccessRestrictedError } from "./organization-plan.service.js";

interface PreviewLead extends PreviewLeadProgress {
  company: Company | undefined;
  isMismatch: boolean;
  lead: LeadWithContext;
}

async function firstLeadsOf({ id: productId }: Product): Promise<LeadWithContext[]> {
  return repositories.lead.listFirstFound({ limit: previewConstants.leadGoal, productId });
}

function areDetailsKnown(
  lead: LeadWithContext,
  company: Company | undefined,
  product: Product,
): boolean {
  const { domain, id, linkedinUrl } = knownCompanyOf(lead);
  const hasKey = [domain, id, linkedinUrl].some((key) => key !== null);
  const hasCompany = hasKey || (hasTargets(product) && namedEmployerOf(lead) !== null);
  const isPersonLookedUp = lead.personId !== null || !hasProfileToFind(lead);

  return isPersonLookedUp && (!hasCompany || company?.enrichedAt != null);
}

function toPreviewLead(
  lead: LeadWithContext,
  company: Company | undefined,
  product: Product,
): Omit<PreviewLead, "listedAt"> {
  const isNew = lead.status === LeadStatus.new;
  const isMismatched = isNew && isMismatch({ company, person: lead.person }, product);

  return {
    company,
    isLookedUp: !isNew || (!isMismatched && areDetailsKnown(lead, company, product)),
    isMismatch: isMismatched,
    lead,
  };
}

function toPreviewLeadDto(
  { company, lead }: PreviewLead,
  grades: readonly SignalGradeWithSignal[],
): PreviewLeadDto {
  return {
    ...toLeadSummary(lead, grades, company),
    industry: cleanUntrustedField(company?.industry),
    location: cleanUntrustedField(lead.person?.location ?? company?.location ?? company?.country),
  };
}

function searchesOf(subscriptions: readonly ProductQueryWithQuery[], isPlanning: boolean) {
  const enabled = new Set(signalSources.enabled());
  const queries = liveOf(subscriptions)
    .map(({ query }) => query)
    .filter(({ source }) => enabled.has(source));

  return {
    done: queries.filter(({ lastRunAt }) => lastRunAt !== null).length,
    planning: isPlanning,
    sources: [...new Set(queries.map(({ source }) => source))].toSorted(),
    total: queries.length,
  };
}

export class LeadPreviewService {
  public async find(organizationId: string): Promise<LeadPreviewDto | null> {
    const product = await repositories.product.findByOrganizationId(organizationId);

    if (product === null || product.previewEndsAt === null) {
      return null;
    }

    const { id: productId, previewEndsAt } = product;
    const [firstLeads, hidden, subscriptions, counts] = await Promise.all([
      firstLeadsOf(product),
      repositories.lead.listHidden(productId),
      repositories.productQuery.listByProductId(productId),
      repositories.signalGrade.countByProductId({
        minScore: engineConstants.leadScoreThreshold,
        productId,
      }),
    ]);
    const now = new Date();
    const [grades, companies] = await Promise.all([
      repositories.signalGrade.listByLeadIds(firstLeads.map(({ id }) => id)),
      companiesOf(firstLeads),
    ]);
    const gradesOf = Map.groupBy(grades, ({ leadId }) => leadId);
    const leads = firstLeads.map((lead, place) => ({
      ...toPreviewLead(lead, companies.get(lead.id), product),
      listedAt: listedAtOf(lead, place, hidden),
    }));
    const isPlanning = isPlanningPreview(product, now);
    const searches = searchesOf(subscriptions, isPlanning);
    const status = previewStatusOf({
      grades: counts,
      isPlanning,
      leads,
      now,
      searches,
      startedAt: previewStartOf(previewEndsAt),
    });

    return {
      status,
      leads: leads
        .filter((lead) => !lead.isMismatch && !isBeingLookedUp(lead, now))
        .map((found) => toPreviewLeadDto(found, gradesOf.get(found.lead.id) ?? [])),
      posts: { found: counts.found, read: counts.graded },
      retryAt:
        status === "failed" && subscriptions.length === 0 ? previewEndsAt.toISOString() : null,
      searches,
    };
  }

  public async assertInPreview(organizationId: string, leadId: string): Promise<void> {
    const product = await repositories.product.findByOrganizationId(organizationId);
    const leads =
      product === null || product.previewEndsAt === null ? [] : await firstLeadsOf(product);

    if (!leads.some(({ id }) => id === leadId)) {
      throw new OrganizationAccessRestrictedError(organizationId);
    }
  }
}

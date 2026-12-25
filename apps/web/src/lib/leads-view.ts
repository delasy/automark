import { routes, time } from "@huglead/shared/constants";
import {
  foundLeadStatuses,
  LeadStatusSchema,
  type LeadActivity,
  type LeadListDto,
  type LeadStatus,
} from "@huglead/shared/dtos";
import * as z from "zod";

export interface LeadsView {
  leadId: string | null;
  page: number;
  status: LeadStatus | null;
}

export const WORKING_REFRESH_MS = time.ONE_SECOND * 15;

const PageSchema = z.coerce.number().int().positive().catch(1);
const WORKING_ACTIVITIES: ReadonlySet<LeadActivity> = new Set(["reading_website", "searching"]);

export function readLeadsView(params: Pick<URLSearchParams, "get">): LeadsView {
  return {
    leadId: params.get("lead") || null,
    page: PageSchema.parse(params.get("page") ?? 1),
    status: LeadStatusSchema.nullable().catch(null).parse(params.get("status")),
  };
}

export function leadsHref(
  organizationSlug: string,
  { leadId = null, page = 1, status = null }: Partial<LeadsView>,
): string {
  const params = new URLSearchParams({
    ...(status !== null && { status }),
    ...(page > 1 && { page: String(page) }),
    ...(leadId !== null && { lead: leadId }),
  });
  const home = routes.organizationHome(organizationSlug);

  return params.size === 0 ? home : `${home}?${params.toString()}`;
}

export function isFindingLeads({ activity, counts }: LeadListDto): boolean {
  return WORKING_ACTIVITIES.has(activity) || counts.new > 0;
}

export function countFoundLeads({ counts }: Pick<LeadListDto, "counts">): number {
  return foundLeadStatuses.reduce((sum, status) => sum + counts[status], 0);
}

export function leadStatusFilters(
  { counts }: Pick<LeadListDto, "counts">,
  shown: LeadStatus | null,
): LeadStatus[] {
  return LeadStatusSchema.options.filter((status) => counts[status] > 0 || status === shown);
}

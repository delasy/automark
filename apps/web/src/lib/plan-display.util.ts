import type {
  BillingInterval,
  SelfServeTeamPlanKey,
  TeamPlanKey,
} from "@automark/shared/constants";
import { emails, planLimits } from "@automark/shared/constants";
import type {
  PlanCatalogEntryDto,
  PlanIntervalPricesDto,
  TeamPlanPriceDto,
  TeamPlanStatusDto,
} from "@automark/shared/dtos";
import { countLabel, formatCurrency } from "@automark/shared/utils";

export const planStatusLabels: Readonly<Record<TeamPlanStatusDto, string>> = {
  active: "active",
  canceled: "canceled",
  past_due: "past due",
  paused: "paused",
  trialing: "trialing",
};

export function formatMemberCount(count: number, cap: number | null): string {
  return cap === null ? countLabel(count, "member") : `${count} of ${cap} members`;
}

export const billingIntervalLabels: Readonly<Record<BillingInterval, string>> = {
  month: "Monthly",
  year: "Annual",
};

export const billingIntervalAdjectives: Readonly<Record<BillingInterval, string>> = {
  month: "monthly",
  year: "annual",
};

export const billingIntervalAdverbs: Readonly<Record<BillingInterval, string>> = {
  month: "monthly",
  year: "annually",
};

export const annualSavingsLabel = "2 months free";

export const CONTACT_SALES_HREF = `mailto:${emails.sales}`;

export const CONTACT_SALES_LABEL = "Contact sales";

export const priceUnavailableLabel = "Price unavailable";

export const recommendedPlan: SelfServeTeamPlanKey = "team";

export const recommendedPlanBadge = "recommended";

export const planIntervalSuffixes: Readonly<Record<BillingInterval, string>> = {
  month: "/mo",
  year: "/yr",
};

export function resolveIntervalPrice(
  prices: PlanIntervalPricesDto,
  interval: BillingInterval,
): TeamPlanPriceDto | null {
  return interval === "year" ? prices.annual : prices.monthly;
}

const NO_CATALOG_PRICES: PlanIntervalPricesDto = { monthly: null, annual: null };

export function findCatalogPrices(
  plans: ReadonlyArray<PlanCatalogEntryDto>,
  plan: TeamPlanKey,
): PlanIntervalPricesDto {
  return plans.find((entry) => entry.plan === plan)?.prices ?? NO_CATALOG_PRICES;
}

export interface PlanFeatureRow {
  label: string;
  value: string;
}

export function formatPlanLimit(plan: TeamPlanKey, cap: number | null): string {
  if (plan === "enterprise") {
    return "Custom";
  }

  return cap === null ? "Unlimited" : String(cap);
}

export function planFeatureRows(plan: TeamPlanKey): ReadonlyArray<PlanFeatureRow> {
  return [{ label: "Members", value: formatPlanLimit(plan, planLimits[plan].members) }];
}

export function formatPlanPrice(plan: TeamPlanKey | null, price: TeamPlanPriceDto | null): string {
  if (price === null) {
    return plan === "enterprise" ? "Contact sales" : "Unavailable";
  }

  return formatCurrency(price.amount, { currency: price.currency });
}

export function formatPlanCyclePrice(
  plan: TeamPlanKey | null,
  price: TeamPlanPriceDto | null,
  interval: BillingInterval,
): string {
  return price === null
    ? formatPlanPrice(plan, price)
    : `${formatPlanPrice(plan, price)}${planIntervalSuffixes[interval]}`;
}

export function formatPlanPriceUnit(
  plan: TeamPlanKey | null,
  price: TeamPlanPriceDto | null,
): string {
  if (price === null) {
    return plan === "enterprise" ? "custom pricing" : "price unavailable";
  }

  return "per team / month";
}

export function formatPlanCyclePriceUnit(
  plan: TeamPlanKey | null,
  price: TeamPlanPriceDto | null,
): string {
  if (price === null) {
    return formatPlanPriceUnit(plan, price);
  }

  return "flat, per team";
}

export function formatPlanMemberCap(plan: TeamPlanKey): string {
  const cap = planLimits[plan].members;

  if (cap === null) {
    return "Custom members";
  }

  return cap === 1 ? "1 member" : `Up to ${cap} members`;
}

const largestSelfServeMemberCap = planLimits.business.members;

export const enterpriseOfferSummary =
  largestSelfServeMemberCap === null
    ? "SSO, SLA"
    : `${largestSelfServeMemberCap}+ members, SSO, SLA`;

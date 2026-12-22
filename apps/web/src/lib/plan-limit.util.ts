import type { PlanCapResource, TeamPlanKey } from "@automark/shared/constants";
import {
  errors,
  nextPlanUp,
  planCapExceededErrors,
  planCapResources,
  planLabels,
  planLimits,
  queryKeys,
  routes,
} from "@automark/shared/constants";
import type { ScheduledPlanDowngradeDto, TeamRole } from "@automark/shared/dtos";
import { PlanLimitReachedResponseSchema } from "@automark/shared/dtos";
import { formatCalendarDate } from "@automark/shared/utils";
import type { QueryClient } from "@tanstack/react-query";
import { canManageTeam } from "../components/teams/members/team-permissions";
import { ApiError } from "./api-response";
import { CONTACT_SALES_HREF, CONTACT_SALES_LABEL } from "./plan-display.util";

export type PlanLimitUpgrade = "billing" | "none" | "sales";

export interface InlineLink {
  href: string;
  label: string;
}

export interface PlanLimitNotice {
  message: string;
  upgrade: PlanLimitUpgrade;
}

export interface PlanCapRefusal {
  plan: TeamPlanKey | null;
  scheduledDowngrade: ScheduledPlanDowngradeDto | null;
}

export const OPEN_BILLING_LABEL = "Open Billing";

const UNKNOWN_PLAN_CAP_REFUSAL: PlanCapRefusal = { plan: null, scheduledDowngrade: null };

const PLAN_LIMIT_HEADLINES: Readonly<Record<PlanCapResource, string>> = {
  members: "Your plan's member limit is reached.",
};

const UNLIMITED_PLAN_CAPS: Readonly<Record<PlanCapResource, string>> = {
  members: "unlimited members",
};

const PLAN_CAP_UNITS: Readonly<Record<PlanCapResource, readonly [string, string]>> = {
  members: ["member", "members"],
};

function planLimitAction(viewerRole: TeamRole): string {
  return viewerRole === "owner" ? "Upgrade to add more." : "Ask your team owner to upgrade.";
}

function getPlanLimitMessage(resource: PlanCapResource, viewerRole: TeamRole): string {
  return `${PLAN_LIMIT_HEADLINES[resource]} ${planLimitAction(viewerRole)}`;
}

export function formatBillingDate(iso: string): string {
  return formatCalendarDate(iso, Date.now());
}

export function formatPlanCap(resource: PlanCapResource, cap: number): string {
  const [singular, plural] = PLAN_CAP_UNITS[resource];

  return `${cap} ${cap === 1 ? singular : plural}`;
}

export function formatPlanCapOrUnlimited(resource: PlanCapResource, cap: number | null): string {
  return cap === null ? UNLIMITED_PLAN_CAPS[resource] : formatPlanCap(resource, cap);
}

function formatUpTo(resource: PlanCapResource, cap: number | null): string {
  return cap === null ? UNLIMITED_PLAN_CAPS[resource] : `up to ${formatPlanCap(resource, cap)}`;
}

function getHeldCapNotice(
  resource: PlanCapResource,
  isOwner: boolean,
  downgrade: ScheduledPlanDowngradeDto,
): PlanLimitNotice | null {
  const cap = planLimits[downgrade.plan][resource];

  if (cap === null) {
    return null;
  }

  const switches =
    `${isOwner ? "Your" : "This"} team switches to ${planLabels[downgrade.plan]} on ` +
    `${formatBillingDate(downgrade.effectiveAt)}, which includes ${formatPlanCap(resource, cap)}.`;

  return isOwner
    ? {
        message: `${switches} Cancel the scheduled downgrade on the Billing page to add more.`,
        upgrade: "billing",
      }
    : {
        message: `${switches} Ask your team owner to cancel the scheduled downgrade.`,
        upgrade: "none",
      };
}

export function getPlanCapNotice(
  resource: PlanCapResource,
  viewerRole: TeamRole,
  refusal: PlanCapRefusal,
): PlanLimitNotice {
  const isOwner = viewerRole === "owner";
  const downgrade = refusal.scheduledDowngrade;
  const held = downgrade === null ? null : getHeldCapNotice(resource, isOwner, downgrade);

  if (held !== null) {
    return held;
  }

  const plan = canManageTeam(viewerRole) ? refusal.plan : null;
  const cap = plan === null ? null : planLimits[plan][resource];

  if (plan === null || cap === null) {
    return {
      message: getPlanLimitMessage(resource, viewerRole),
      upgrade: isOwner ? "billing" : "none",
    };
  }

  const included =
    `${isOwner ? "Your" : "This team's"} ${planLabels[plan]} plan includes ` +
    `${formatPlanCap(resource, cap)}.`;
  const next = nextPlanUp(plan, resource);

  if (next === "enterprise") {
    return isOwner
      ? { message: `${included} Contact sales about Enterprise.`, upgrade: "sales" }
      : { message: `${included} Ask your team owner to upgrade to Enterprise.`, upgrade: "none" };
  }

  const offer = `${planLabels[next]} for ${formatUpTo(resource, planLimits[next][resource])}`;

  return isOwner
    ? { message: `${included} Upgrade to ${offer}.`, upgrade: "billing" }
    : { message: `${included} Ask your team owner to upgrade to ${offer}.`, upgrade: "none" };
}

export function planLimitUpgradeLink(
  upgrade: PlanLimitUpgrade,
  teamSlug: string,
): InlineLink | null {
  if (upgrade === "billing") {
    return { href: routes.teamBilling(teamSlug), label: OPEN_BILLING_LABEL };
  }

  return upgrade === "sales" ? { href: CONTACT_SALES_HREF, label: CONTACT_SALES_LABEL } : null;
}

export function isPlanLimitReachedError(err: unknown): boolean {
  return err instanceof ApiError && err.message === errors.PLAN_LIMIT_REACHED;
}

export function getPlanCapExceededResource(err: unknown): PlanCapResource | null {
  if (!(err instanceof ApiError)) {
    return null;
  }

  const code = err.message;

  return planCapResources.find((resource) => planCapExceededErrors[resource] === code) ?? null;
}

export function invalidateTeamPlanOnCapError(
  queryClient: QueryClient,
  err: unknown,
  teamId: string,
): void {
  if (getPlanCapExceededResource(err) !== null) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.teamPlan(teamId) });
  }
}

export function getPlanCapRefusal(err: unknown): PlanCapRefusal {
  if (!(err instanceof ApiError)) {
    return UNKNOWN_PLAN_CAP_REFUSAL;
  }

  const parsed = PlanLimitReachedResponseSchema.safeParse(err.body);

  return parsed.success
    ? { plan: parsed.data.plan, scheduledDowngrade: parsed.data.scheduledDowngrade ?? null }
    : UNKNOWN_PLAN_CAP_REFUSAL;
}
